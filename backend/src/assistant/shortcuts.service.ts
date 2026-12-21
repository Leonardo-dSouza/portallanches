import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  answerNotFound,
  conversationNotFound,
  refineRejection,
  shortcutNotFound,
  staleQuery,
} from './assistant-errors.js';
import type { AnswerCard, CardBody } from './contracts/answer-parts.js';
import type { ConversationMessage } from './contracts/conversation.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import {
  defaultShortcutLabel,
  relativeShortcutInput,
  runnableShortcutInput,
} from './domain/pinned-query.js';
import { RecentClicks, REPEATED_CLICK_MS } from './domain/recent-clicks.js';
import { isToolInput } from './domain/refined-input.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import {
  SHORTCUT_REPOSITORY,
  type NewShortcut,
  type ShortcutRepository,
  type StoredShortcut,
} from './persistence/shortcut-repository.js';
import { recordedCard } from './recorded-option.js';
import {
  parseShortcutBody,
  parseShortcutLabel,
  parseShortcutRun,
  type ShortcutBody,
} from './shortcut-input.js';

/** Até 8 por usuário (spec da Etapa 1.5, seção 13): os botões cabem acima do campo da pergunta. */
export const MAX_SHORTCUTS = 8;

/** Cartões que se fixam: todos os de consulta (a conta e o "não achei" não têm pergunta que se repete). */
const PINNABLE_KINDS: readonly CardBody['kind'][] = [
  'product_sales',
  'stock',
  'forecast',
  'monthly_sales',
  'supply_prices',
  'supply_purchases',
  'supply_consumption',
  'neighborhood_sales',
  'daily_sales',
  'product_ranking',
  'category_sales',
  'weekday_sales',
  'sales_summary',
  'expenses',
  'product_costs',
];

/** Botão da pergunta salva: a entrada da ferramenta fica no servidor. */
export type ShortcutView = { id: number; label: string; tool: string };

const viewOf = ({ id, label, tool }: StoredShortcut): ShortcutView => ({
  id,
  label,
  tool,
});

function pinnableCard(card: AnswerCard): AnswerCard {
  if (PINNABLE_KINDS.includes(card.kind)) return card;
  throw refineRejection(
    `Cartão ${card.kind} não se fixa: esperado um de [${PINNABLE_KINDS.join(', ')}]`,
  );
}

/**
 * Perguntas salvas: fixar um cartão guarda a ferramenta e a entrada com período relativo; rodar grava o rótulo
 * como pergunta do dono e a resposta só com o cartão, sem modelo (mesmo caminho do refino). Só as do dono.
 *
 * @example await shortcuts.run(admin, 5, { conversationId: 3 }) // mensagem com o cartão da semana corrente
 */
@Injectable()
export class ShortcutsService {
  // Duplo clique no botão da pergunta salva: o segundo devolve a resposta do primeiro, sem gravar de novo.
  private readonly clicks: RecentClicks<ConversationMessage>;

  constructor(
    @Inject(SHORTCUT_REPOSITORY)
    private readonly shortcuts: ShortcutRepository,
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(DeterministicAnswerService)
    private readonly answers: DeterministicAnswerService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
  ) {
    const now = () => clock().getTime();
    this.clicks = new RecentClicks(REPEATED_CLICK_MS, now);
  }

  async list(user: SessionUser): Promise<ShortcutView[]> {
    return (await this.shortcuts.list(user.id)).map(viewOf);
  }

  async create(user: SessionUser, body: unknown): Promise<ShortcutView> {
    const pinned = parseShortcutBody(body);
    const query = await this.pinnedQuery(user, pinned);
    const total = (await this.shortcuts.list(user.id)).length;
    if (total >= MAX_SHORTCUTS) {
      throw new ConflictException(
        `Já há ${total} perguntas salvas: esperado no máximo ${MAX_SHORTCUTS}; apague uma antes de fixar outra`,
      );
    }
    const label = pinned.label ?? defaultShortcutLabel(query.tool, query.input);
    return viewOf(await this.shortcuts.create(user.id, { ...query, label }));
  }

  async rename(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<ShortcutView> {
    const label = parseShortcutLabel(body);
    if (!(await this.shortcuts.rename(user.id, id, label))) {
      throw shortcutNotFound(id);
    }
    return { ...viewOf(await this.owned(user, id)), label };
  }

  async remove(user: SessionUser, id: number): Promise<void> {
    if (!(await this.shortcuts.remove(user.id, id))) throw shortcutNotFound(id);
  }

  async run(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<ConversationMessage> {
    const { conversationId } = parseShortcutRun(body);
    const key = [user.id, id, conversationId].join(':');
    return this.clicks.once(key, () => this.runIn(user, id, conversationId));
  }

  private async runIn(
    user: SessionUser,
    id: number,
    conversationId: number,
  ): Promise<ConversationMessage> {
    const shortcut = await this.owned(user, id);
    const conversation = await this.repository.findConversation(
      user.id,
      conversationId,
    );
    if (!conversation) throw conversationNotFound(conversationId);
    const today = toBusinessDate(this.clock(), this.timeZone);
    const { tool, label } = shortcut;
    const input = runnableShortcutInput(tool, shortcut.input, today);
    const asked = { conversationId, tool, input, question: label };
    return this.answers.answer(user, {
      ...asked,
      refineOf: null,
      model: 'shortcut',
    });
  }

  private async owned(user: SessionUser, id: number): Promise<StoredShortcut> {
    const shortcut = await this.shortcuts.find(user.id, id);
    if (!shortcut) throw shortcutNotFound(id);
    return shortcut;
  }

  /** A ferramenta e a entrada do passo que gerou o cartão, com o período relativo. */
  private async pinnedQuery(
    user: SessionUser,
    pinned: ShortcutBody,
  ): Promise<Omit<NewShortcut, 'label'> & { input: Record<string, unknown> }> {
    const { messageId } = pinned;
    const answer = await this.repository.findAnswerMessage(user.id, messageId);
    if (!answer) throw answerNotFound(messageId);
    const card = pinnableCard(recordedCard(answer, pinned.cardIndex));
    const step = card.source
      ? await this.repository.findStep(card.source.runId, card.source.stepIndex)
      : null;
    if (!step?.tool || !isToolInput(step.input)) throw staleQuery(messageId);
    const input = relativeShortcutInput(step.tool, step.input, card);
    return { tool: step.tool, input };
  }
}
