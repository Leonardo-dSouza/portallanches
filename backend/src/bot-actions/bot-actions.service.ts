import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { isAnswer } from '../common/short-answer.js';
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
import { isOnlyOpening, parseExpense } from './domain/expense-command.js';
import type { ActionDraft } from './domain/expense-draft.js';
import { fixQuestion, plainReply } from './domain/expense-questions.js';
import { helpReply, helpTopicOf, type HelpTopic } from './domain/help.js';
import {
  MENU_PAGES,
  MENU_QUESTIONS,
  menuReply,
  pageOf,
} from './domain/menu.js';
import { isNameless } from './domain/new-expense.js';
import { yesOrNo } from './domain/yes-no.js';
import { parseEdit, type TypedEdit } from './domain/typed-answer.js';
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
  'Tem mais de um lançamento esperando. Toque no botão do resumo certo.';
const FAILED =
  'Não consegui agora. Tente de novo daqui a pouco. Se era um Confirmar, toque nele outra vez: se já tiver gravado, eu aviso.';

interface OpenChat {
  open: ActionDraft[];
  waiting: ActionDraft | null;
  moment: ChatMoment;
}

type Asked = { action: BotActionName; step: BotActionStep };

const isWaiting = ({ details }: ActionDraft, now: Date): boolean =>
  details.asked !== null && new Date(details.asked.until) > now;

const isAsking = (draft: ActionDraft | null): boolean =>
  draft?.details.asked?.field === 'missing';

const isArmed = ({ details }: ActionDraft): boolean =>
  details.asked?.field === 'confirm';

/** O rascunho com pergunta aberta há menos tempo; nulo se a espera já passou. O "sim" do resumo tem regra própria. */
function waitingOf(open: ActionDraft[], now: Date): ActionDraft | null {
  const waiting = open.filter(
    (draft) => isWaiting(draft, now) && !isArmed(draft),
  );
  const untilOf = ({ details }: ActionDraft) => details.asked?.until ?? '';
  return waiting.reduce<ActionDraft | null>(
    (last, draft) => (last && untilOf(last) > untilOf(draft) ? last : draft),
    null,
  );
}

/** Entre a pergunta do lançamento e a da nota, o texto responde à última feita: as duas esperam o mesmo tempo. */
const lastAsked = (
  waiting: ActionDraft | null,
  { invoiceAskedUntil }: ChatMoment,
): ActionDraft | null =>
  (waiting?.details.asked?.until ?? '') > (invoiceAskedUntil ?? '')
    ? waiting
    : null;

/** Quem responde em até 4 linhas curtas; mais do que isso é texto colado, e fica como veio. */
function inOneLine(text: string): string {
  const lines = text.trim().split(/\s*\n\s*/);
  const isShort =
    lines.length <= 4 && lines.every(({ length }) => length <= 60);
  return isShort ? lines.join(', ') : text;
}

/** Porta de entrada dos lançamentos: decide se a mensagem é daqui e a leva à conversa certa. */
@Injectable()
export class BotActionsService implements BotActions {
  /** De que o bot falou por último a cada pessoa. Reiniciar esquece, e a ajuda volta a preferir a nota. */
  private readonly latest = new Map<number, 'expense' | 'invoice'>();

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
    const page = pageOf(text, user.name);
    const topic = helpTopicOf(text);
    const action = topic ? 'help' : (page?.name ?? 'expense');
    const asked: Asked = { action, step: 'text' };
    return this.answered(user, asked, async () => {
      const open = await this.drafts.listOpen(user.id);
      // Quem mostrar o resumo de novo volta a esperar o "sim".
      await this.disarm(open);
      if (page) return page.reply;
      if (topic) return this.help(user, topic, { open, moment });
      return this.conversation(user, text, { open, moment });
    });
  }

  /** Começo de um lançamento, "sim" do resumo, mudança escrita ou resposta; nulo se não for nada disso. */
  private async conversation(
    user: SessionUser,
    text: string,
    { open, moment }: Omit<OpenChat, 'waiting'>,
  ): Promise<ActionReply | null> {
    const { sparing } = moment;
    const waiting = lastAsked(waitingOf(open, this.clock()), moment);
    const current = isOnlyOpening(text) && this.currentOf(open);
    // "Quero lançar" no meio de um gasto pede para seguir com ele, e não é o nome do item nem um gasto novo.
    if (current) return this.expenses.present(user, current, sparing);
    const command = parseExpense(text);
    if (command && !(isAsking(waiting) && isNameless(command)))
      return this.expenses.start(user, command, sparing);
    const agreed = await this.agreed(user, text, { open, waiting, moment });
    if (agreed) return agreed;
    const edit = parseEdit(text);
    if (edit && open.length > 0)
      return this.edit(user, edit, { open, waiting, moment });
    return waiting && this.reply(user, text, { open, waiting, moment });
  }

  /** O gasto de que se fala: o que tem pergunta aberta, ou o do resumo que acabou de ser mostrado. */
  private currentOf(open: ActionDraft[]): ActionDraft | null {
    const now = this.clock();
    const armed = open.find((draft) => isArmed(draft) && isWaiting(draft, now));
    return waitingOf(open, now) ?? armed ?? null;
  }

  /** A resposta do que o bot perguntou; nulo se o texto não parece uma. */
  private async reply(
    user: SessionUser,
    text: string,
    { waiting, moment }: OpenChat,
  ): Promise<ActionReply | null> {
    if (!waiting) return null;
    // Com nota aberta, várias linhas podem ser correções dela.
    const canJoin = isAsking(waiting) && moment.openInvoices === 0;
    const typed = canJoin ? inOneLine(text) : text;
    return isAnswer(typed)
      ? this.expenses.answer(user, waiting, typed, moment.sparing)
      : null;
  }

  /** "sim" grava e "não" pergunta o que corrigir, só se o último a falar foi o resumo do único lançamento aberto. */
  private async agreed(
    user: SessionUser,
    text: string,
    { open, waiting, moment }: OpenChat,
  ): Promise<ActionReply | null> {
    const answer = yesOrNo(text);
    const isOnly = open.length === 1 && moment.openInvoices === 0;
    if (!answer || waiting || !isOnly) return null;
    const [draft] = open;
    if (!isArmed(draft) || !isWaiting(draft, this.clock())) return null;
    return answer === 'yes'
      ? this.expenses.confirm(user, draft, moment.sparing)
      : fixQuestion(draft);
  }

  /**
   * A conversa foi para outro assunto: um "sim" depois disso pode ser resposta a outra pergunta e não grava. Os
   * botões do resumo continuam valendo.
   *
   * @example await actions.lookAway(user) // foto de nota chegando
   */
  async lookAway(user: SessionUser): Promise<void> {
    await this.disarm(await this.drafts.listOpen(user.id));
  }

  /**
   * @example actions.invoiceShown(user) // o próximo "ajuda" é o da nota
   */
  invoiceShown({ id }: SessionUser): void {
    this.latest.set(id, 'invoice');
  }

  private help(
    { id }: SessionUser,
    topic: HelpTopic,
    { open, moment }: Omit<OpenChat, 'waiting'>,
  ): ActionReply {
    return helpReply(topic, {
      hasExpense: open.length > 0,
      hasInvoice: moment.openInvoices > 0,
      latest: this.latest.get(id) ?? 'invoice',
    });
  }

  private async disarm(open: ActionDraft[]): Promise<void> {
    for (const draft of open.filter(isArmed))
      await this.drafts.wait(draft, null);
  }

  /**
   * @example await actions.button(user, 'acao:confirmar:5:2', moment) // 'Gasto #153 gravado: …'
   */
  async button(
    user: SessionUser,
    id: string,
    moment: ChatMoment,
  ): Promise<ActionReply | MenuQuestion> {
    const { sparing } = moment;
    const pressed = parseAction(id);
    await this.lookAway(user);
    if (pressed?.verb === 'menu') return this.menu(user, pressed.value, moment);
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
    moment: ChatMoment,
  ): Promise<ActionReply | MenuQuestion> {
    const question = MENU_QUESTIONS[value];
    if (question) return { question };
    const asked: Asked = { action: 'menu', step: 'button' };
    return this.answered(user, asked, async () => {
      if (value === 'gasto') {
        this.latest.set(user.id, 'expense');
        return this.expenses.begin(user, moment.sparing);
      }
      if (value !== 'ajuda') return MENU_PAGES[value] ?? menuReply(user.name);
      const open = await this.drafts.listOpen(user.id);
      return this.help(user, 'open', { open, moment });
    });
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
      if (answer) this.answeredAs(asked, userId, startedAt);
      return answer;
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        return plainReply(error.message);
      const name = error instanceof Error ? error.name : typeof error;
      this.log({ event: 'bot_action_failed', ...asked, userId, error: name });
      return plainReply(FAILED);
    }
  }

  private answeredAs(asked: Asked, userId: number, startedAt: number): void {
    if (asked.action === 'expense') this.latest.set(userId, 'expense');
    const ms = this.clock().getTime() - startedAt;
    this.log({ event: 'bot_action_answered', ...asked, userId, ms });
  }
}
