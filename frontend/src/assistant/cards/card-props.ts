import type { AnswerCard, AnswerOption } from '../../api/assistant-card-types';

/** Cartão de um tipo, já estreitado pelo `kind`. */
export type CardOf<K extends AnswerCard['kind']> = Extract<
  AnswerCard,
  { kind: K }
>;

/** Clique numa opção do cartão `cardIndex` da mensagem (refino, incluir, lembrar). */
export type OptionHandler = (cardIndex: number, option: AnswerOption) => void;

/** O que todo cartão com botão recebe: onde está na mensagem, o clique e se há resposta correndo. */
export interface CardActions {
  index: number;
  onOption: OptionHandler;
  busy: boolean;
}
