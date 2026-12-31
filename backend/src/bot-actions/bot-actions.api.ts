// Contrato público dos lançamentos em conversa (2026-12-28): o módulo do WhatsApp entrega o texto ou o toque e
// envia o que voltar. Nenhuma IA participa.
import type { SessionUser } from '../auth/session-user.js';
import type { ChatChoice, ChatList } from '../common/chat-choice.js';

export const BOT_ACTIONS = Symbol('BOT_ACTIONS');

/** Começo do id de todo botão e linha de lista daqui. */
export const ACTION_PREFIX = 'acao:';

/** O id é `acao:<verbo>:<rascunho>:<versao>[:<valor>]`. */
export type ActionChoice = ChatChoice;

export interface ActionReply {
  text: string;
  /** Até 3; vazio quando a resposta é só texto ou tem lista. */
  buttons: ActionChoice[];
  list: ChatList | null;
}

/** Consulta do menu: vai ao assistente como se a pessoa tivesse digitado. */
export interface MenuQuestion {
  question: string;
}

/** O que só o canal sabe no momento da mensagem. */
export interface ChatMoment {
  /** Notas abertas na conversa: "confirmar" escrito com mais de um lançamento aberto não diz qual. */
  openInvoices: number;
  /** Até quando a nota espera uma resposta escrita (o nome do insumo); nulo se não perguntou nada. */
  invoiceAskedUntil: string | null;
  /** A cota do mês está acabando: pergunta só o indispensável. */
  sparing: boolean;
}

export interface BotActions {
  /** Nulo: não é daqui; segue para a nota e o assistente. */
  text(
    user: SessionUser,
    text: string,
    moment: ChatMoment,
  ): Promise<ActionReply | null>;
  button(
    user: SessionUser,
    id: string,
    moment: ChatMoment,
  ): Promise<ActionReply | MenuQuestion>;
  /** A mensagem é de outro assunto (foto, nota): um "sim" depois dela não grava o lançamento aberto. */
  lookAway(user: SessionUser): Promise<void>;
  /** O bot acabou de falar da nota: com um gasto aberto também, "ajuda" passa a ser a dela. */
  invoiceShown(user: SessionUser): void;
}
