import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  BOT_ACTION_LOG,
  type BotActionLog,
  type BotActionName,
  type BotActionStep,
} from './bot-action-log.js';
import type {
  ActionReply,
  BotActions,
  ChatMoment,
  MenuQuestion,
} from './bot-actions.api.js';
import { parseAction } from './domain/action-buttons.js';
import { parseExpense } from './domain/expense-command.js';
import type { ActionDraft } from './domain/expense-draft.js';
import { fixQuestion, plainReply } from './domain/expense-questions.js';
import {
  MENU_PAGES,
  MENU_QUESTIONS,
  MENU_REPLY,
  pageOf,
} from './domain/menu.js';
import { isAnswer, parseEdit, type TypedEdit } from './domain/typed-answer.js';
import { ExpenseChatService } from './expense-chat.service.js';
import {
  ACTION_DRAFTS,
  type ActionDraftRepository,
} from './persistence/action-draft-repository.js';

const IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;
/** O prazo da página de privacidade. */
const CLOSED_LIMIT_MS = 90 * IDLE_LIMIT_MS;
const EXPIRED = 'Esse lançamento venceu. Mande de novo.';
const MANY_OPEN =
  'Há mais de um lançamento aberto. Use os botões do resumo certo.';
const FAILED =
  'Não consegui agora. Tente de novo daqui a pouco. Se era um Confirmar, toque nele outra vez: se já tiver gravado, eu aviso.';

interface OpenChat {
  open: ActionDraft[];
  waiting: ActionDraft | null;
  moment: ChatMoment;
}

type Asked = { action: BotActionName; step: BotActionStep };

/** O rascunho que espera resposta há menos tempo; nulo se a espera já passou. */
function waitingOf(open: ActionDraft[], now: Date): ActionDraft | null {
  const waiting = open.filter(
    ({ details }) => details.asked && new Date(details.asked.until) > now,
  );
  const untilOf = ({ details }: ActionDraft) => details.asked?.until ?? '';
  return waiting.reduce<ActionDraft | null>(
    (last, draft) => (last && untilOf(last) > untilOf(draft) ? last : draft),
    null,
  );
}

/** Porta de entrada dos lançamentos: decide se a mensagem é daqui e a leva à conversa certa. */
@Injectable()
export class BotActionsService implements BotActions {
  constructor(
    @Inject(ExpenseChatService) private readonly expenses: ExpenseChatService,
    @Inject(ACTION_DRAFTS) private readonly drafts: ActionDraftRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BOT_ACTION_LOG) private readonly log: BotActionLog,
  ) {}

  /**
   * @example await actions.text(user, 'gasto gelo 20', moment) // a próxima pergunta ou o resumo
   * @example await actions.text(user, 'quanto vendi hoje?', moment) // null: pergunta ao assistente
   */
  text(
    user: SessionUser,
    text: string,
    moment: ChatMoment,
  ): Promise<ActionReply | null> {
    const page = pageOf(text);
    const action = page?.name ?? 'expense';
    const asked: Asked = { action, step: 'text' };
    return this.answered(user, asked, async () => {
      if (page) return page.reply;
      const command = parseExpense(text);
      if (command) return this.expenses.start(user, command, moment.sparing);
      const open = await this.drafts.listOpen(user.id);
      const waiting = waitingOf(open, this.clock());
      const edit = parseEdit(text);
      if (edit && open.length > 0)
        return this.edit(user, edit, { open, waiting, moment });
      return waiting && isAnswer(text)
        ? this.expenses.answer(user, waiting, text, moment.sparing)
        : null;
    });
  }

  /**
   * @example await actions.button(user, 'acao:confirmar:5:2', moment) // 'Gasto #153 gravado: …'
   */
  button(
    user: SessionUser,
    id: string,
    { sparing }: ChatMoment,
  ): Promise<ActionReply | MenuQuestion> {
    const pressed = parseAction(id);
    if (pressed?.verb === 'menu')
      return this.menu(user, pressed.value, sparing);
    const step = pressed?.verb === 'confirmar' ? 'confirm' : 'button';
    return this.answered(user, { action: 'expense', step }, async () =>
      pressed
        ? this.expenses.button(user, pressed, sparing)
        : plainReply(EXPIRED),
    );
  }

  private async menu(
    user: SessionUser,
    value: string,
    sparing: boolean,
  ): Promise<ActionReply | MenuQuestion> {
    const question = MENU_QUESTIONS[value];
    if (question) return { question };
    const asked: Asked = { action: 'menu', step: 'button' };
    return this.answered(user, asked, async () =>
      value === 'gasto'
        ? this.expenses.begin(user, sparing)
        : (MENU_PAGES[value] ?? MENU_REPLY),
    );
  }

  /** Escrito, só vale se não há dúvida de qual lançamento é: o que está em pergunta, ou o único aberto. */
  private async edit(
    user: SessionUser,
    edit: TypedEdit,
    { open, waiting, moment }: OpenChat,
  ): Promise<ActionReply> {
    const { sparing } = moment;
    const isOnly = open.length + moment.openInvoices === 1;
    const draft = waiting ?? (isOnly ? open[0] : null);
    if (!draft) return plainReply(MANY_OPEN);
    switch (edit.kind) {
      case 'confirm':
        return this.expenses.confirm(user, draft, sparing);
      case 'cancel':
        return this.expenses.cancel(user, draft);
      case 'fix':
        return fixQuestion(draft);
      case 'set':
        return this.expenses.edit(user, draft, edit, edit.text, sparing);
    }
  }

  /** Só o motivo de um 4xx chega à pessoa; o resto pode trazer dado do banco e vira texto fixo. */
  private async answered<T extends ActionReply | null>(
    user: SessionUser,
    asked: Asked,
    reply: () => Promise<T>,
  ): Promise<T | ActionReply> {
    const startedAt = this.clock().getTime();
    const userId = user.id;
    try {
      await this.drafts.purge({
        idle: new Date(startedAt - IDLE_LIMIT_MS),
        closed: new Date(startedAt - CLOSED_LIMIT_MS),
      });
      const answer = await reply();
      const ms = this.clock().getTime() - startedAt;
      if (answer)
        this.log({ event: 'bot_action_answered', ...asked, userId, ms });
      return answer;
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        return plainReply(error.message);
      const name = error instanceof Error ? error.name : typeof error;
      this.log({ event: 'bot_action_failed', ...asked, userId, error: name });
      return plainReply(FAILED);
    }
  }
}
