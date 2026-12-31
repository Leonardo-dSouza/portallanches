import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { isAnswer } from '../common/short-answer.js';
import type { PressedButton } from './domain/chat-replies.js';
import type { DraftChoices, InvoiceDraft } from './domain/draft-choices.js';
import type { InvoiceReply } from './invoice-chat.api.js';
import { InvoiceViewService } from './invoice-view.service.js';
import { LinkItemsService } from './link-items.service.js';
import {
  INVOICE_DRAFTS,
  type InvoiceDraftRepository,
} from './persistence/invoice-draft-repository.js';

/** A conversa da ligação: uma pergunta por mensagem, e o resumo só no fim. */
@Injectable()
export class LinkChatService {
  constructor(
    @Inject(INVOICE_DRAFTS) private readonly drafts: InvoiceDraftRepository,
    @Inject(LinkItemsService) private readonly links: LinkItemsService,
    @Inject(InvoiceViewService) private readonly view: InvoiceViewService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Sem posição, pergunta de todos os itens que faltam.
   *
   * @example await linkChat.start(user, draft, 4) // 'Item 4 · … Qual é o insumo?'
   */
  async start(
    user: SessionUser,
    draft: InvoiceDraft,
    position: number | null,
  ): Promise<InvoiceReply> {
    const positions =
      position === null ? await this.view.linkablePositions(draft) : [position];
    return this.proceed(user, draft, this.links.begin(draft, positions));
  }

  /**
   * @example await linkChat.press(user, draft, pressed) // a próxima pergunta ou, no fim, o resumo
   */
  async press(
    user: SessionUser,
    draft: InvoiceDraft,
    pressed: PressedButton,
  ): Promise<InvoiceReply> {
    if (pressed.action === 'ligar') return this.start(user, draft, null);
    return this.proceed(user, draft, await this.links.press(draft, pressed));
  }

  /**
   * Nulo: não há pergunta aberta, ou o texto é outra coisa.
   *
   * @example await linkChat.typed(user, 'água com gás 500ml')
   */
  async typed(user: SessionUser, text: string): Promise<InvoiceReply | null> {
    if (!isAnswer(text)) return null;
    const draft = await this.drafts.current(user.id);
    if (!draft || !this.isAsking(draft)) return null;
    const read = await this.links.typed(draft, text);
    if (read?.kind === 'answer') return this.proceed(user, draft, read.choices);
    return read && read.reply;
  }

  /**
   * O que a pessoa precisa ver agora: a pergunta aberta ou o resumo.
   *
   * @example await linkChat.present(user, draft)
   */
  present(user: SessionUser, draft: InvoiceDraft): Promise<InvoiceReply> {
    return draft.choices.linking
      ? this.links.question(draft)
      : this.view.summaryOf(user, draft);
  }

  /** Até quando um texto responde à pergunta; nulo se não há pergunta ou o prazo passou. */
  async askingUntil(user: SessionUser): Promise<string | null> {
    const draft = await this.drafts.current(user.id);
    return draft && this.isAsking(draft)
      ? (draft.choices.linking?.until ?? null)
      : null;
  }

  private isAsking({ choices: { linking } }: InvoiceDraft): boolean {
    return linking !== null && new Date(linking.until) > this.clock();
  }

  /** Acabaram as perguntas: o resumo volta uma vez, com o que ficou decidido. */
  private async proceed(
    user: SessionUser,
    draft: InvoiceDraft,
    choices: DraftChoices,
  ): Promise<InvoiceReply> {
    const { linking } = choices;
    const isOver = !linking || linking.queue.length === 0;
    if (!isOver)
      return this.links.question(await this.drafts.saveChoices(draft, choices));
    const closed = { ...choices, linking: null };
    const saved = await this.drafts.saveChoices(draft, closed);
    return this.view.linkedSummary(user, saved, linking?.done ?? []);
  }
}
