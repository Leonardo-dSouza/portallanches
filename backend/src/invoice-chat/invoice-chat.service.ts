import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  UnprocessableEntityException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceEntrySummary,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import {
  ALL_OUTSIDE,
  ALREADY_OPEN,
  buttonsOf,
  CLOSED_INVOICE,
  FAILED_INVOICE,
  NEXT_UNSEEN,
  NO_OPEN_INVOICE,
  OLD_BUTTON,
  PASTED_RECEIPT,
  parseButton,
  plainReply,
  prefixed,
  savedText,
  typeListText,
  unclearText,
} from './domain/chat-replies.js';
import { GLOSSARY_TEXT } from './domain/command-glossary.js';
import {
  applyCommand,
  stockPositionsOf,
  type DraftChoices,
  type EditContext,
  type InvoiceDraft,
} from './domain/draft-choices.js';
import type { InvoiceCommand } from './domain/invoice-command.js';
import {
  formatFor,
  readInvoiceMessage,
  type TypedLine,
} from './domain/invoice-message.js';
import { applyLines } from './domain/line-corrections.js';
import { changeLines } from './domain/change-lines.js';
import { infoText, noteText } from './domain/invoice-summary.js';
import {
  INVOICE_CHAT_LOG,
  type InvoiceChatLog,
  type InvoiceChatStep,
} from './invoice-chat-log.js';
import type { InvoiceChat, InvoiceReply } from './invoice-chat.api.js';
import { InvoiceIntakeService } from './invoice-intake.service.js';
import {
  INVOICE_DRAFTS,
  type InvoiceDraftRepository,
} from './persistence/invoice-draft-repository.js';

/** "confirmar" escrito duas vezes seguidas: o segundo chega antes de a pessoa ler a próxima nota. */
const READING_MS = 5000;
const IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

/** Nota em conversa: abre pela foto ou pelo texto, aceita correções e grava o gasto só depois do Confirmar. */
@Injectable()
export class InvoiceChatService implements InvoiceChat, OnApplicationBootstrap {
  /** Quando a próxima da fila foi mostrada, por usuário. */
  private readonly nextShownAt = new Map<number, number>();

  constructor(
    @Inject(InvoiceIntakeService) private readonly intake: InvoiceIntakeService,
    @Inject(INVOICE_EXPENSE_ENTRY) private readonly entry: InvoiceExpenseEntry,
    @Inject(INVOICE_DRAFTS) private readonly drafts: InvoiceDraftRepository,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(INVOICE_CHAT_LOG) private readonly log: InvoiceChatLog,
  ) {}

  /** O que caiu no meio do Confirmar volta a abrir; se o gasto já entrou, confirmar de novo diz qual é. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.drafts.releaseAll();
    } catch (error) {
      const name = errorName(error);
      this.log({ event: 'invoice_chat_startup_failed', error: name });
    }
  }

  /**
   * @example await chat.photo(user, jpeg, onWaiting) // o resumo da nota, com Confirmar e Cancelar
   */
  photo(
    user: SessionUser,
    jpeg: Uint8Array,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply> {
    return this.answered(user, 'photo', async () =>
      this.open(user, await this.intake.fromPhoto(jpeg, onWaiting)),
    );
  }

  /**
   * @example await chat.text(user, 'fora 4', onWaiting) // o resumo atualizado
   * @example await chat.text(user, 'quanto vendi hoje?', onWaiting) // null: pergunta ao assistente
   */
  text(
    user: SessionUser,
    text: string,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply | null> {
    return this.answered(user, 'text', async () => {
      const invoice = await this.intake.fromText(text, onWaiting);
      if (invoice) return this.open(user, invoice);
      return this.typed(user, text);
    });
  }

  /** Nulo: é pergunta ao assistente. */
  private async typed(
    user: SessionUser,
    text: string,
  ): Promise<InvoiceReply | null> {
    const message = readInvoiceMessage(text);
    switch (message?.kind) {
      case 'receipt':
        return plainReply(PASTED_RECEIPT);
      case 'command':
        return this.obey(user, message.command);
      case 'lines':
        return this.obeyLines(user, message.lines);
      case 'unclear':
        return this.explain(user, text);
      case undefined:
        return null;
    }
  }

  /** Sem nota aberta, um texto só parecido com correção é pergunta ao assistente. */
  private async explain(
    user: SessionUser,
    text: string,
  ): Promise<InvoiceReply | null> {
    const draft = await this.drafts.current(user.id);
    return draft && plainReply(unclearText(formatFor(text)));
  }

  /** Todas as linhas valem juntas, com um resumo e uma versão nova só. */
  private async obeyLines(
    user: SessionUser,
    lines: readonly TypedLine[],
  ): Promise<InvoiceReply | null> {
    const draft = await this.drafts.current(user.id);
    if (draft)
      return this.correct(user, draft, (context) =>
        applyLines(draft, lines, context),
      );
    const isOnlyCommands = lines.every(({ command }) => command !== null);
    return isOnlyCommands ? plainReply(NO_OPEN_INVOICE) : null;
  }

  /**
   * @example await chat.button(user, 'nota:confirmar:5:2') // 'Gasto #152 gravado: …'
   */
  button(user: SessionUser, id: string): Promise<InvoiceReply> {
    return this.answered(user, 'button', async () => {
      const pressed = parseButton(id);
      const draft = await this.drafts.current(user.id);
      if (!pressed || !draft) return plainReply(CLOSED_INVOICE);
      const isCurrent =
        pressed.draftId === draft.id && pressed.version === draft.version;
      if (!isCurrent)
        return prefixed(OLD_BUTTON, await this.summaryOf(user, draft));
      return pressed.action === 'confirmar'
        ? this.confirm(user, draft)
        : this.cancel(user, draft);
    });
  }

  /**
   * @example await chat.openCount(user) // 1
   */
  openCount({ id }: SessionUser): Promise<number> {
    return this.drafts.openCount(id);
  }

  /** Só o motivo de um 4xx chega à pessoa; o resto pode trazer dado do banco e vira texto fixo. */
  private async answered<T extends InvoiceReply | null>(
    user: SessionUser,
    step: InvoiceChatStep,
    reply: () => Promise<T>,
  ): Promise<T | InvoiceReply> {
    const startedAt = this.clock().getTime();
    const userId = user.id;
    try {
      await this.drafts.deleteIdleSince(new Date(startedAt - IDLE_LIMIT_MS));
      const answer = await reply();
      const ms = this.clock().getTime() - startedAt;
      if (answer)
        this.log({ event: 'invoice_chat_answered', step, userId, ms });
      return answer;
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        return plainReply(error.message);
      this.logFailure(user, step, error);
      return plainReply(FAILED_INVOICE);
    }
  }

  private async open(
    user: SessionUser,
    invoice: NfceInvoice,
  ): Promise<InvoiceReply> {
    const start = await this.entry.start(user, invoice);
    // Sem isto a nota nasceria com um erro que a conversa não deixa corrigir.
    if (start.outsidePositions.length === invoice.items.length)
      throw new UnprocessableEntityException(ALL_OUTSIDE);
    const choices = { ...start, itemDiscounts: [], excludedStock: [] };
    const result = await this.drafts.add(user.id, invoice, choices);
    if (result === 'already_open')
      return prefixed(ALREADY_OPEN, await this.opened(user));
    const count = await this.drafts.openCount(user.id);
    if (count === 1) return this.opened(user);
    return plainReply(
      `Nota de ${start.description} lida. Há ${count} na fila.`,
    );
  }

  private async obey(
    user: SessionUser,
    command: InvoiceCommand,
  ): Promise<InvoiceReply> {
    if (command.kind === 'help') return plainReply(GLOSSARY_TEXT);
    const draft = await this.drafts.current(user.id);
    if (!draft) return plainReply(NO_OPEN_INVOICE);
    switch (command.kind) {
      case 'confirm':
      case 'cancel':
        return this.finish(user, draft, command.kind);
      case 'listTypes':
        return plainReply(typeListText(await this.entry.activeTypes()));
      case 'listItems':
        return plainReply(await this.itemsOf(draft));
      case 'incomplete':
        return plainReply(`Faltou completar. Exemplo: ${command.example}`);
      default:
        return this.correct(user, draft, (context) =>
          applyCommand(draft, command, context),
        );
    }
  }

  /** Pelo texto não dá para saber de qual nota a pessoa falava; o botão diz. */
  private async finish(
    user: SessionUser,
    draft: InvoiceDraft,
    action: 'confirm' | 'cancel',
  ): Promise<InvoiceReply> {
    const shownAt = this.nextShownAt.get(user.id) ?? 0;
    if (this.clock().getTime() - shownAt <= READING_MS)
      return prefixed(NEXT_UNSEEN, await this.summaryOf(user, draft));
    return action === 'confirm'
      ? this.confirm(user, draft)
      : this.cancel(user, draft);
  }

  private async correct(
    user: SessionUser,
    draft: InvoiceDraft,
    change: (context: EditContext) => DraftChoices,
  ): Promise<InvoiceReply> {
    const [today, types] = await Promise.all([
      this.today(user),
      this.entry.activeTypes(),
    ]);
    const choices = change({ today, types });
    const saved = await this.drafts.saveChoices(draft, choices);
    return this.summaryOf(user, saved, draft.choices);
  }

  private async confirm(
    user: SessionUser,
    draft: InvoiceDraft,
  ): Promise<InvoiceReply> {
    const { expenseTypeId } = draft.choices;
    const types = await this.entry.activeTypes();
    if (expenseTypeId === null || !types.some(({ id }) => id === expenseTypeId))
      return prefixed(
        'Falta escolher o tipo antes de confirmar.',
        plainReply(typeListText(types)),
      );
    const claimed = await this.drafts.claim(draft.id, draft.version);
    if (!claimed) return this.currentOr(user);
    const saved = await this.save(user, draft, expenseTypeId);
    return this.withNext(user, saved);
  }

  /** Grava a nota reservada. Se falhar, ela volta a abrir, a não ser que já esteja em outro gasto. */
  private async save(
    user: SessionUser,
    draft: InvoiceDraft,
    expenseTypeId: number,
  ): Promise<string> {
    try {
      const summary = await this.entry.summarize(draft.invoice, draft.choices);
      const text = await this.record(user, draft, expenseTypeId, summary);
      await this.discardSaved(user, draft);
      return text;
    } catch (error) {
      const usedElsewhere = await this.useOf(draft.invoice.accessKey);
      if (usedElsewhere === null) {
        await this.drafts.release(draft.id);
        throw error;
      }
      await this.drafts.remove(draft.id);
      return usedElsewhere;
    }
  }

  private async record(
    user: SessionUser,
    { invoice, choices }: InvoiceDraft,
    expenseTypeId: number,
    summary: InvoiceEntrySummary,
  ): Promise<string> {
    const { description, businessDate } = choices;
    const stockPositions = stockPositionsOf(choices, summary.stockCandidates);
    const expense = await this.entry.create(user, {
      invoice,
      expenseTypeId,
      description,
      amount: summary.businessAmount,
      choices,
      stockPositions,
      businessDate,
    });
    const entered = summary.stockCandidates.filter(({ position }) =>
      stockPositions.includes(position),
    );
    return savedText(
      expense,
      entered.map(({ supplyName }) => supplyName),
    );
  }

  /** O gasto já entrou: se o rascunho não apagar, dizer que falhou levaria a lançar de novo. */
  private async discardSaved(
    user: SessionUser,
    draft: InvoiceDraft,
  ): Promise<void> {
    try {
      await this.drafts.remove(draft.id);
    } catch (error) {
      this.logFailure(user, 'discard', error);
    }
  }

  /** O aviso de que a nota já está num gasto; nulo se está livre. */
  private async useOf(accessKey: string): Promise<string | null> {
    try {
      await this.entry.assertUnused(accessKey);
      return null;
    } catch (error) {
      return error instanceof ConflictException ? error.message : null;
    }
  }

  private async cancel(
    user: SessionUser,
    draft: InvoiceDraft,
  ): Promise<InvoiceReply> {
    await this.drafts.remove(draft.id);
    return this.withNext(
      user,
      `Nota de ${draft.choices.description} cancelada.`,
    );
  }

  /** Terminada uma nota, a resposta já traz a próxima da fila. Se ela falhar, ainda diz o que foi feito. */
  private async withNext(
    user: SessionUser,
    text: string,
  ): Promise<InvoiceReply> {
    try {
      const next = await this.drafts.current(user.id);
      if (!next) return plainReply(text);
      const reply = prefixed(text, await this.withItems(user, next));
      this.nextShownAt.set(user.id, this.clock().getTime());
      return reply;
    } catch (error) {
      this.logFailure(user, 'next', error);
      return plainReply(text);
    }
  }

  private logFailure(
    user: SessionUser,
    step: InvoiceChatStep,
    error: unknown,
  ): void {
    const name = errorName(error);
    this.log({
      event: 'invoice_chat_failed',
      step,
      userId: user.id,
      error: name,
    });
  }

  private async currentOr(user: SessionUser): Promise<InvoiceReply> {
    const draft = await this.drafts.current(user.id);
    return draft ? this.summaryOf(user, draft) : plainReply(CLOSED_INVOICE);
  }

  /** A nota que a pessoa acabou de mandar: a lista e as informações. */
  private async opened(user: SessionUser): Promise<InvoiceReply> {
    const draft = await this.drafts.current(user.id);
    return draft ? this.withItems(user, draft) : plainReply(CLOSED_INVOICE);
  }

  private async withItems(
    user: SessionUser,
    draft: InvoiceDraft,
  ): Promise<InvoiceReply> {
    const [note, reply] = await Promise.all([
      this.itemsOf(draft),
      this.summaryOf(user, draft),
    ]);
    return { ...reply, note };
  }

  private async itemsOf(draft: InvoiceDraft): Promise<string> {
    const { invoice, choices } = draft;
    return noteText(draft, await this.entry.summarize(invoice, choices));
  }

  /** Só as informações, com os botões; depois de uma correção, começa pelo que mudou. */
  private async summaryOf(
    user: SessionUser,
    draft: InvoiceDraft,
    before?: DraftChoices,
  ): Promise<InvoiceReply> {
    const [summary, types, today] = await Promise.all([
      this.entry.summarize(draft.invoice, draft.choices),
      this.entry.activeTypes(),
      this.today(user),
    ]);
    const type = types.find(({ id }) => id === draft.choices.expenseTypeId);
    const typeName = type?.name ?? null;
    const stockPositions = stockPositionsOf(
      draft.choices,
      summary.stockCandidates,
    );
    const changes = before
      ? changeLines(before, draft.choices, { typeName, stockPositions })
      : [];
    return {
      text: infoText(draft, summary, { typeName, today }, changes),
      buttons: buttonsOf(draft),
    };
  }

  /** A noite de hoje pela regra do sistema, sem criar o fechamento. */
  private async today(user: SessionUser): Promise<string> {
    return (await this.closings.getFor(user)).businessDate;
  }
}
