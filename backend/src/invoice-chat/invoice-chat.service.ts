import {
  HttpException,
  Inject,
  Injectable,
  UnprocessableEntityException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import {
  ALL_OUTSIDE,
  ALREADY_OPEN,
  CLOSED_INVOICE,
  FAILED_INVOICE,
  LINK_CHANGED,
  NEXT_UNSEEN,
  NO_OPEN_INVOICE,
  OLD_BUTTON,
  PASTED_RECEIPT,
  parseButton,
  plainReply,
  prefixed,
  typeListText,
  unclearText,
} from './domain/chat-replies.js';
import { GLOSSARY_TEXT } from './domain/command-glossary.js';
import {
  applyCommand,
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
import {
  INVOICE_CHAT_LOG,
  type InvoiceChatLog,
  type InvoiceChatStep,
} from './invoice-chat-log.js';
import type { InvoiceChat, InvoiceReply } from './invoice-chat.api.js';
import { InvoiceIntakeService } from './invoice-intake.service.js';
import { InvoiceViewService } from './invoice-view.service.js';
import { LinkChatService } from './link-chat.service.js';
import { LinkItemsService } from './link-items.service.js';
import {
  INVOICE_DRAFTS,
  type InvoiceDraftRepository,
} from './persistence/invoice-draft-repository.js';
import { SaveInvoiceService } from './save-invoice.service.js';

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
    @Inject(InvoiceViewService) private readonly view: InvoiceViewService,
    @Inject(SaveInvoiceService) private readonly saver: SaveInvoiceService,
    @Inject(LinkItemsService) private readonly links: LinkItemsService,
    @Inject(LinkChatService) private readonly linkChat: LinkChatService,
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
    // Com a pergunta da ligação aberta, o que não é comando pode ser o nome do insumo.
    if (!message || message.kind === 'unclear') {
      const linked = await this.linkChat.typed(user, text);
      if (linked) return linked;
    }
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
        return prefixed(OLD_BUTTON, await this.linkChat.present(user, draft));
      if (pressed.action === 'confirmar') return this.confirm(user, draft);
      return pressed.action === 'cancelar'
        ? this.cancel(user, draft)
        : this.linkChat.press(user, draft, pressed);
    });
  }

  /**
   * @example await chat.openCount(user) // 1
   */
  openCount({ id }: SessionUser): Promise<number> {
    return this.drafts.openCount(id);
  }

  /**
   * @example await chat.askingUntil(user) // '2026-12-31T18:10:00.000Z', ou null sem pergunta
   */
  askingUntil(user: SessionUser): Promise<string | null> {
    return this.linkChat.askingUntil(user);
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
    invoice: PurchaseDocument,
  ): Promise<InvoiceReply> {
    const start = await this.entry.start(user, invoice);
    // Sem isto a nota nasceria com um erro que a conversa não deixa corrigir.
    if (start.outsidePositions.length === invoice.items.length)
      throw new UnprocessableEntityException(ALL_OUTSIDE);
    const choices = {
      ...start,
      itemDiscounts: [],
      excludedStock: [],
      links: [],
      skippedCodes: await this.links.skippedCodes(invoice),
      linking: null,
    };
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
        return plainReply(await this.view.itemsOf(draft));
      case 'link':
        return this.linkChat.start(user, draft, command.position);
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
      return prefixed(NEXT_UNSEEN, await this.view.summaryOf(user, draft));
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
      this.view.today(user),
      this.entry.activeTypes(),
    ]);
    // A correção mostra o resumo de novo: as perguntas de ligação voltam pelo botão dele.
    const choices = { ...change({ today, types }), linking: null };
    const saved = await this.drafts.saveChoices(draft, choices);
    return this.view.summaryOf(user, saved, draft.choices);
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
    const current = await this.links.withoutStale(draft);
    if (current) return this.showChanged(user, draft, current);
    const claimed = await this.drafts.claim(draft.id, draft.version);
    if (!claimed) return this.currentOr(user);
    const saved = await this.saver.save(user, draft, expenseTypeId);
    return this.withNext(user, saved);
  }

  /** Alguém ligou um item em Compras durante a conversa: vale o de lá, e a pessoa confere de novo. */
  private async showChanged(
    user: SessionUser,
    draft: InvoiceDraft,
    choices: DraftChoices,
  ): Promise<InvoiceReply> {
    const saved = await this.drafts.saveChoices(draft, choices);
    return prefixed(LINK_CHANGED, await this.view.withItems(user, saved));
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
      const reply = prefixed(text, await this.view.withItems(user, next));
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
    return draft
      ? this.linkChat.present(user, draft)
      : plainReply(CLOSED_INVOICE);
  }

  /** A nota que a pessoa acabou de mandar: a lista e as informações. */
  private async opened(user: SessionUser): Promise<InvoiceReply> {
    const draft = await this.drafts.current(user.id);
    return draft
      ? this.view.withItems(user, draft)
      : plainReply(CLOSED_INVOICE);
  }
}
