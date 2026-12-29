import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  MANUAL_EXPENSE_ENTRY,
  type ManualExpenseEntry,
} from '../expenses/expenses.api.js';
import type { ActionReply } from './bot-actions.api.js';
import type { PressedAction } from './domain/action-buttons.js';
import type { ExpenseCommand } from './domain/expense-command.js';
import type {
  ActionDraft,
  AskedField,
  ExpenseDetails,
  StoredDraft,
  WaitingFor,
} from './domain/expense-draft.js';
import { assertMoneyFits, paidCents } from './domain/expense-money.js';
import {
  fixQuestion,
  isField,
  lineQuestion,
  plainReply,
  prefixed,
  SKIP_PLACE,
} from './domain/expense-questions.js';
import { EMPTY_EXPENSE, newExpense } from './domain/new-expense.js';
import { withoutLine, withTypedItem } from './domain/line-edit.js';
import { nightOfDay } from './domain/spoken-day.js';
import { missingOf } from './domain/missing.js';
import { withAnswer } from './domain/typed-answer.js';
import { DraftLinesService } from './draft-lines.service.js';
import { ExpenseViewService, type Question } from './expense-view.service.js';
import { FillAnswerService, type Change } from './fill-answer.service.js';
import {
  ACTION_DRAFTS,
  DraftTaken,
  type ActionDraftRepository,
} from './persistence/action-draft-repository.js';
import { SaveExpenseService } from './save-expense.service.js';

const EXPIRED = 'Esse lançamento venceu. Mande de novo.';
const OLD_BUTTON = 'Esse botão era de um resumo antigo. O certo agora é este:';
const CANCELED = 'Certo, cancelei. Nada foi gravado.';
const WAS_CANCELED = 'Esse gasto já foi cancelado. Nada foi gravado.';
const REMOVE_TEXT = /^(?:tirar|tira|remover)$/i;

const changed = (details: ExpenseDetails): Change => ({
  details,
  problems: [],
});

/** Gasto em conversa: abre pelo texto, pergunta o que falta, aceita correções e leva ao Confirmar. */
@Injectable()
export class ExpenseChatService {
  constructor(
    @Inject(ACTION_DRAFTS) private readonly drafts: ActionDraftRepository,
    @Inject(MANUAL_EXPENSE_ENTRY) private readonly entry: ManualExpenseEntry,
    @Inject(DraftLinesService) private readonly lines: DraftLinesService,
    @Inject(ExpenseViewService) private readonly view: ExpenseViewService,
    @Inject(SaveExpenseService) private readonly saver: SaveExpenseService,
    @Inject(FillAnswerService) private readonly fill: FillAnswerService,
  ) {}

  /**
   * Começa um lançamento. O anterior que ainda estava nas perguntas é descartado; os que já têm resumo ficam.
   *
   * @example await chat.start(user, parseExpense('gasto gelo 20')!, false) // 'Em qual lugar e qual é o tipo do gasto?'
   */
  async start(
    user: SessionUser,
    command: ExpenseCommand,
    sparing: boolean,
  ): Promise<ActionReply> {
    const tonight = await this.tonight(user);
    const businessDate = nightOfDay(command.day, tonight);
    const night = await this.entry.night(user, businessDate);
    const details = newExpense(command, night);
    assertMoneyFits(details);
    const open = await this.drafts.listOpen(user.id);
    const unfinished = open.filter((draft) => !draft.details.summarized);
    for (const draft of unfinished) await this.drafts.cancel(draft);
    return this.advance(user, null, changed(details), sparing);
  }

  /** "Gasto ou compra" do menu: a próxima mensagem não precisa começar com a palavra. */
  begin(user: SessionUser, sparing: boolean): Promise<ActionReply> {
    return this.start(user, EMPTY_EXPENSE, sparing);
  }

  /** O texto que responde ao que o bot perguntou. Se não servir, repete a pergunta com o motivo. */
  async answer(
    user: SessionUser,
    draft: ActionDraft,
    text: string,
    sparing: boolean,
  ): Promise<ActionReply> {
    const { asked } = draft.details;
    if (!asked || asked.field === 'confirm')
      return this.present(user, draft, sparing);
    const { field, line } = asked;
    return field === 'missing'
      ? this.fillIn(user, draft, text, sparing)
      : this.set(user, draft, { field, line }, text, sparing);
  }

  /** Guarda o que a resposta disse, em qualquer ordem, e pergunta só o que ainda faltar. */
  private async fillIn(
    user: SessionUser,
    draft: ActionDraft,
    text: string,
    sparing: boolean,
  ): Promise<ActionReply> {
    const missing = missingOf(draft.details, sparing);
    if (!missing) return this.present(user, draft, sparing);
    try {
      const tonight = await this.tonight(user);
      const { details } = draft;
      const change = await this.fill.apply(details, missing, text, tonight);
      return await this.advance(user, draft, change, sparing);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      const again = await this.present(user, draft, sparing);
      return prefixed(error.message, again);
    }
  }

  /** Mudança escrita, como `valor 38,50`. A quantidade não diz de qual item é: com vários, o bot pergunta. */
  async edit(
    user: SessionUser,
    draft: ActionDraft,
    question: Question,
    text: string,
    sparing: boolean,
  ): Promise<ActionReply> {
    const { lines } = draft.details;
    if (question.field !== 'quantity')
      return this.set(user, draft, question, text, sparing);
    if (lines.every(({ supply }) => supply === null))
      return plainReply('Nenhum item daqui mexe no estoque.');
    return lines.length > 1
      ? lineQuestion(draft, 'quantity')
      : this.set(user, draft, question, text, sparing);
  }

  /** Aplica a resposta; se ela não servir, repete a pergunta com o motivo. */
  private async set(
    user: SessionUser,
    draft: ActionDraft,
    question: Question,
    text: string,
    sparing: boolean,
  ): Promise<ActionReply> {
    try {
      const change = await this.changeOf(user, draft, question, text);
      return await this.advance(user, draft, change, sparing);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      const again = await this.ask(draft, question);
      return prefixed(error.message, again);
    }
  }

  async button(
    user: SessionUser,
    pressed: PressedAction,
    sparing: boolean,
  ): Promise<ActionReply> {
    const draft = await this.drafts.find(user.id, pressed.draftId);
    if (draft?.status !== 'OPEN') return this.closedReply(draft);
    if (draft.version !== pressed.version)
      return prefixed(OLD_BUTTON, await this.present(user, draft, sparing));
    switch (pressed.verb) {
      case 'confirmar':
        return this.confirm(user, draft, sparing);
      case 'cancelar':
        return this.cancel(user, draft);
      case 'corrigir':
        return fixQuestion(draft);
      case 'tipos':
        return this.view.types(draft, Number(pressed.value) || 0);
      default:
        return this.choose(user, draft, pressed, sparing);
    }
  }

  /** Grava, ou diz por que não. O toque repetido responde com o que já foi gravado. */
  async confirm(
    user: SessionUser,
    draft: ActionDraft,
    sparing: boolean,
  ): Promise<ActionReply> {
    if (missingOf(draft.details, true))
      return this.present(user, draft, sparing);
    try {
      return await this.saver.save(user, draft);
    } catch (error) {
      if (!(error instanceof DraftTaken)) throw error;
      return this.afterTaken(user, draft, sparing);
    }
  }

  async cancel(user: SessionUser, draft: ActionDraft): Promise<ActionReply> {
    if (await this.drafts.cancel(draft)) return plainReply(CANCELED);
    return this.afterTaken(user, draft, false);
  }

  /** O que a pessoa precisa ver agora: a pergunta com o que falta ou o resumo. Daqui em diante espera a resposta. */
  async present(
    user: SessionUser,
    draft: ActionDraft,
    sparing: boolean,
  ): Promise<ActionReply> {
    const missing = missingOf(draft.details, sparing);
    const field = missing ? 'missing' : 'confirm';
    await this.drafts.wait(draft, this.view.waitingFor(field));
    return missing
      ? this.view.missing(draft, missing)
      : this.view.summary(user, draft);
  }

  private async choose(
    user: SessionUser,
    draft: ActionDraft,
    { verb, value }: PressedAction,
    sparing: boolean,
  ): Promise<ActionReply> {
    const { details } = draft;
    if (verb === 'campo') return this.askField(draft, value);
    if (verb === 'linha') return this.askLine(draft, value);
    if (verb === 'item') {
      const change = await this.lines.choose(
        details,
        this.lineFor(details, 'item'),
        value,
      );
      return this.advance(user, draft, change, sparing);
    }
    const chosen =
      verb === 'tipo'
        ? { ...details, expenseTypeId: await this.activeType(Number(value)) }
        : withChosenPlace(details, value);
    return this.advance(user, draft, changed(chosen), sparing);
  }

  /** `item.2`: o campo e a linha escolhidos na lista. */
  private async askLine(
    draft: ActionDraft,
    value: string,
  ): Promise<ActionReply> {
    const [field, position] = value.split('.');
    const line = Number(position);
    const exists = isField(field) && draft.details.lines[line] !== undefined;
    return exists ? this.ask(draft, { field, line }) : fixQuestion(draft);
  }

  /** Com vários itens, primeiro pergunta de qual deles se fala. */
  private async askField(
    draft: ActionDraft,
    field: string,
  ): Promise<ActionReply> {
    if (!isField(field)) return fixQuestion(draft);
    const isMany = draft.details.lines.length > 1;
    if (isMany && (field === 'item' || field === 'quantity'))
      return lineQuestion(draft, field);
    return this.ask(draft, { field, line: this.lineFor(draft.details, field) });
  }

  /** A linha de que se fala: a que espera a escolha, ou a que tem o campo. */
  private lineFor({ lines }: ExpenseDetails, field: AskedField): number {
    const index =
      field === 'quantity'
        ? lines.findIndex(({ supply }) => supply !== null)
        : lines.findIndex(({ settled }) => !settled);
    return Math.max(index, 0);
  }

  private async changeOf(
    user: SessionUser,
    { details }: ActionDraft,
    { field, line }: Question,
    text: string,
  ): Promise<Change> {
    switch (field) {
      case 'item':
        return this.withItem(details, line, text);
      case 'quantity':
        return changed(await this.lines.withQuantity(details, line, text));
      case 'type':
        return changed({ ...details, expenseTypeId: await this.typeIn(text) });
      default:
        return changed(
          withAnswer(details, field, text, await this.tonight(user)),
        );
    }
  }

  private withItem(
    details: ExpenseDetails,
    index: number,
    text: string,
  ): Change {
    if (REMOVE_TEXT.test(text.trim()) && details.lines.length > 1)
      return changed(withoutLine(details, index));
    return changed(withTypedItem(details, index, text));
  }

  /** O número da lista de tipos ou o nome dele. */
  private async typeIn(text: string): Promise<number> {
    const types = await this.entry.activeTypes();
    const typed = text.trim().toLowerCase();
    const type = /^\d{1,3}$/.test(typed)
      ? types[Number(typed) - 1]
      : types.find(({ name }) => name.toLowerCase() === typed);
    if (type) return type.id;
    // `tipo` sozinho só pede a lista.
    if (typed === '') throw new BadRequestException('Escolha o tipo:');
    throw new BadRequestException(
      `Não achei o tipo "${typed.slice(0, 40)}": esperado um da lista, de 1 a ${types.length}.`,
    );
  }

  private async activeType(id: number): Promise<number | null> {
    const types = await this.entry.activeTypes();
    return types.some((type) => type.id === id) ? id : null;
  }

  /** A noite em andamento pela regra do Caixa: até as 6h, a de ontem enquanto estiver aberta. */
  private async tonight(user: SessionUser): Promise<string> {
    return (await this.entry.night(user)).businessDate;
  }

  /** Guarda a mudança e segue para a próxima pergunta ou para o resumo. */
  private async advance(
    user: SessionUser,
    draft: ActionDraft | null,
    { details, problems: before }: Change,
    sparing: boolean,
  ): Promise<ActionReply> {
    const settled = await this.lines.settle(details);
    assertMoneyFits(settled.details);
    const ready = await this.withSuggestedType(settled.details);
    const missing = missingOf(ready, sparing);
    const field = missing ? 'missing' : 'confirm';
    const saved = await this.store(user, draft, ready, field);
    const reply = missing
      ? await this.view.missing(saved, missing)
      : await this.view.summary(user, saved, paidBefore(draft));
    const problems = [...before, ...settled.problems];
    return problems.length > 0 ? prefixed(problems.join('\n'), reply) : reply;
  }

  private async store(
    user: SessionUser,
    draft: ActionDraft | null,
    details: ExpenseDetails,
    field: WaitingFor,
  ): Promise<ActionDraft> {
    const { closed } = await this.entry.night(user, details.businessDate);
    const stored = {
      ...details,
      nightClosed: closed,
      summarized: details.summarized || field === 'confirm',
      asked: this.view.waitingFor(field),
    };
    return draft
      ? this.drafts.save(draft, stored)
      : this.drafts.add(user.id, stored);
  }

  private async ask(
    draft: ActionDraft,
    question: Question,
  ): Promise<ActionReply> {
    const asked = this.view.waitingFor(question.field, question.line);
    const saved = await this.drafts.save(draft, { ...draft.details, asked });
    return this.view.question(saved, question);
  }

  /** O tipo do último gasto igual, se ainda estiver ativo: não pergunta o que já sabe. */
  private async withSuggestedType(
    details: ExpenseDetails,
  ): Promise<ExpenseDetails> {
    const isReady = details.lines.every(({ settled }) => settled);
    if (!isReady || details.expenseTypeId !== null) return details;
    const last = await this.view.lastLike(details);
    if (!last) return details;
    const expenseTypeId = await this.activeType(last.expenseTypeId);
    return { ...details, expenseTypeId };
  }

  private async afterTaken(
    user: SessionUser,
    { id }: ActionDraft,
    sparing: boolean,
  ): Promise<ActionReply> {
    const draft = await this.drafts.find(user.id, id);
    if (draft?.status !== 'OPEN') return this.closedReply(draft);
    return prefixed(OLD_BUTTON, await this.present(user, draft, sparing));
  }

  private closedReply(draft: StoredDraft | null): ActionReply {
    if (!draft) return plainReply(EXPIRED);
    return draft.status === 'DONE'
      ? plainReply(`Já estava gravado: ${draft.resultText}.`)
      : plainReply(WAS_CANCELED);
  }
}

/** O pago do último resumo, para mostrar "era R$ 35,00"; nulo se ainda não houve resumo. */
const paidBefore = (draft: ActionDraft | null): number | null =>
  draft?.details.summarized ? paidCents(draft.details) : null;

/** O botão do lugar leva `=` antes do nome, para um lugar chamado "pular" não virar o outro botão. */
function withChosenPlace(
  details: ExpenseDetails,
  value: string,
): ExpenseDetails {
  const place = value === SKIP_PLACE ? details.place : value.replace(/^=/, '');
  return { ...details, place, placeSettled: true };
}
