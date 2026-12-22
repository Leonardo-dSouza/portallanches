import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { AskAssistantService } from './ask-assistant.service.js';
import {
  STALE_QUERY_TEXT,
  type AssistantChat,
  type ChatAnswer,
  type ChatMenuEntry,
  type ChatNotice,
} from './assistant.api.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { askNotice, choiceNotice, noticeOf } from './chat-notices.js';
import { ERROR_MESSAGES } from './constants/assistant-instructions.js';
import type { StoredAnswer } from './contracts/conversation.js';
import type { AssistantStreamEvent } from './contracts/stream-events.js';
import { DETAILS_ENTRY, answerMenu } from './domain/answer-menu.js';
import { cardText } from './domain/card-text.js';
import { idleCutoff } from './domain/conversation-retention.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import { RefineAnswerService } from './refine-answer.service.js';

// O modelo às vezes marca negrito em Markdown; no WhatsApp os asteriscos apareceriam (mesma regra da aba).
const BOLD_PAIR = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g;

type AnswerContent = Pick<
  StoredAnswer,
  'id' | 'content' | 'cards' | 'unverified'
>;

/** Resposta nascida de uma escolha: o conteúdo é o próprio cartão. */
const isOnlyCard = ({ cards, content }: AnswerContent): boolean =>
  cards.map(cardText).includes(content);

/** "Não achei" já está na frase: não há tabela para abrir. */
const hasDetails = (message: AnswerContent): boolean =>
  !isOnlyCard(message) &&
  message.cards.some((card) => card.kind !== 'supply_not_found');

const menuFor = (message: AnswerContent): ChatMenuEntry[] => [
  ...(hasDetails(message) ? [DETAILS_ENTRY] : []),
  ...answerMenu(message.cards),
];

function chatAnswerOf(message: AnswerContent): ChatAnswer {
  const onlyCard = isOnlyCard(message);
  return {
    kind: 'answer',
    messageId: message.id,
    sentence: onlyCard ? null : message.content.replace(BOLD_PAIR, '$2'),
    cardTexts: onlyCard ? message.cards.map(cardText) : [],
    unverified: message.unverified,
    menu: menuFor(message),
  };
}

/** Sem menu próprio: os números mostrados com a resposta continuam valendo. */
const detailsOf = ({ id, cards }: AnswerContent): ChatAnswer => ({
  kind: 'answer',
  messageId: id,
  sentence: null,
  cardTexts: cards.map(cardText),
  unverified: [],
  menu: [],
});

/** O assistente para canais sem tela: junta a resposta inteira em vez de transmitir, com o menu numerado. */
@Injectable()
export class AssistantChatService implements AssistantChat {
  constructor(
    @Inject(AssistantConversationsService)
    private readonly conversations: AssistantConversationsService,
    @Inject(AskAssistantService) private readonly asker: AskAssistantService,
    @Inject(RefineAnswerService) private readonly refiner: RefineAnswerService,
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async ask(
    user: SessionUser,
    question: string,
  ): Promise<ChatAnswer | ChatNotice> {
    try {
      return await this.answerTo(user, question);
    } catch (error) {
      return askNotice(error, question);
    }
  }

  async menuOf(
    user: SessionUser,
    answerId: number,
  ): Promise<ChatMenuEntry[] | null> {
    const answer = await this.repository.findAnswerMessage(user.id, answerId);
    return answer && menuFor(answer);
  }

  async choose(
    user: SessionUser,
    answerId: number,
    { cardIndex, optionId }: ChatMenuEntry,
  ): Promise<ChatAnswer | ChatNotice> {
    if (optionId === DETAILS_ENTRY.optionId) {
      return this.details(user, answerId);
    }
    try {
      const click = { cardIndex, optionId };
      return chatAnswerOf(await this.refiner.refine(user, answerId, click));
    } catch (error) {
      return choiceNotice(error);
    }
  }

  async recover(): Promise<void> {
    const now = this.clock();
    await this.repository.failRunning(now);
    await this.repository.deleteAllIdleConversations(idleCutoff(now));
  }

  private async details(
    user: SessionUser,
    answerId: number,
  ): Promise<ChatAnswer | ChatNotice> {
    const answer = await this.repository.findAnswerMessage(user.id, answerId);
    return answer ? detailsOf(answer) : noticeOf(STALE_QUERY_TEXT);
  }

  private async answerTo(
    user: SessionUser,
    question: string,
  ): Promise<ChatAnswer | ChatNotice> {
    const id = await this.conversations.currentFor(user, 'WHATSAPP');
    const prepared = await this.asker.prepare(user, id, { text: question });
    const events: AssistantStreamEvent[] = [];
    await this.asker.answer(prepared, {
      // Ninguém fecha a "aba" aqui; o limite de 60 s do runner continua valendo.
      signal: new AbortController().signal,
      emit: (event) => events.push(event),
    });
    return this.outcomeOf(user, events.at(-1));
  }

  private async outcomeOf(
    user: SessionUser,
    last: AssistantStreamEvent | undefined,
  ): Promise<ChatAnswer | ChatNotice> {
    if (last?.type === 'error') return noticeOf(last.message);
    const saved =
      last?.type === 'done'
        ? await this.repository.findAnswerMessage(user.id, last.messageId)
        : null;
    if (!saved) return noticeOf(ERROR_MESSAGES.PROVIDER_UNAVAILABLE);
    return chatAnswerOf(saved);
  }
}
