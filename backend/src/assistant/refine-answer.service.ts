import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  answerNotFound,
  refineRejection,
  staleQuery,
} from './assistant-errors.js';
import type { AnswerCard, AnswerOption } from './contracts/answer-parts.js';
import type {
  ConversationMessage,
  StoredAnswer,
} from './contracts/conversation.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { RecentClicks } from './domain/recent-clicks.js';
import { refinedToolInput, type RefineChoice } from './domain/refined-input.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import { parseRefineBody, type RefineBody } from './refine-input.js';

/** Duplo clique ou aba que reenvia: o mesmo clique em 10 s devolve a mesma mensagem (risco 8). */
const REPEATED_CLICK_MS = 10_000;

const clickKey = (userId: number, messageId: number, click: RefineBody) =>
  [
    userId,
    messageId,
    click.cardIndex,
    click.optionId,
    click.periodo?.de ?? '',
    click.periodo?.ate ?? '',
  ].join(':');

function cardAt(answer: StoredAnswer, cardIndex: number): AnswerCard {
  const card = answer.cards.at(cardIndex);
  if (card) return card;
  const valid = answer.cards.map((_card, index) => index).join(', ');
  throw refineRejection(
    `Cartão ${cardIndex} não existe na mensagem ${answer.id}: esperado um de [${valid}]`,
  );
}

function optionOf(card: AnswerCard, click: RefineBody): AnswerOption {
  const option = card.options.find((item) => item.id === click.optionId);
  if (option) return option;
  const valid = card.options.map((item) => item.id).join(', ');
  throw refineRejection(
    `Opção "${click.optionId}" não existe no cartão ${click.cardIndex}: esperado uma de [${valid}]`,
  );
}

/** O que o clique muda; "Lembrar que …" grava apelido (outra rota) e "Outro período…" exige as datas. */
function choiceOf(option: AnswerOption, click: RefineBody): RefineChoice {
  if (option.kind === 'period')
    return { kind: 'period', period: option.period };
  if (option.kind === 'include') {
    return { kind: 'include', productIds: option.productIds };
  }
  if (option.kind === 'custom_period' && click.periodo) {
    return { kind: 'period', period: click.periodo };
  }
  if (option.kind === 'custom_period') {
    throw refineRejection(
      `Opção "${option.id}" sem periodo: esperado { "periodo": { "de": "AAAA-MM-DD", "ate": "AAAA-MM-DD" } } no corpo`,
    );
  }
  throw refineRejection(
    `Opção "${option.id}" grava um apelido, não refaz a consulta: esperado POST /assistant/aliases`,
  );
}

/**
 * Clique num botão de cartão: confere dono (404), cartão e opção gravados (422), acha o passo de origem (404
 * "consulta antiga" sem ele) e refaz a ferramenta sem o modelo, numa mensagem nova que aponta a de origem.
 *
 * @example await refiner.refine(admin, 42, { cardIndex: 0, optionId: 'mes-2026-11' }) // mensagem nova com o cartão de novembro
 */
@Injectable()
export class RefineAnswerService {
  private readonly clicks: RecentClicks<ConversationMessage>;

  constructor(
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(DeterministicAnswerService)
    private readonly answers: DeterministicAnswerService,
    @Inject(CLOCK) clock: Clock,
  ) {
    const now = () => clock().getTime();
    this.clicks = new RecentClicks(REPEATED_CLICK_MS, now);
  }

  async refine(
    user: SessionUser,
    messageId: number,
    body: unknown,
  ): Promise<ConversationMessage> {
    const click = parseRefineBody(body);
    const key = clickKey(user.id, messageId, click);
    return this.clicks.once(key, () => this.redo(user, messageId, click));
  }

  private async redo(
    user: SessionUser,
    messageId: number,
    click: RefineBody,
  ): Promise<ConversationMessage> {
    const answer = await this.repository.findAnswerMessage(user.id, messageId);
    if (!answer) throw answerNotFound(messageId);
    const card = cardAt(answer, click.cardIndex);
    const choice = choiceOf(optionOf(card, click), click);
    const step = card.source
      ? await this.repository.findStep(card.source.runId, card.source.stepIndex)
      : null;
    if (!step?.tool) throw staleQuery(messageId);
    const input = refinedToolInput(step.tool, step.input, choice);
    if (!input) throw notApplicable(click.optionId, step.tool);
    const { conversationId } = answer;
    const request = { conversationId, tool: step.tool, input };
    return this.answers.answer(user, {
      ...request,
      question: null,
      refineOf: messageId,
      model: 'refine',
    });
  }
}

const notApplicable = (optionId: string, tool: string) =>
  refineRejection(
    `Opção "${optionId}" não serve para ${tool}: esperado incluir produtos só nas vendas por produto`,
  );
