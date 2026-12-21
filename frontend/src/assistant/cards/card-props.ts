import type { AnswerCard, AnswerOption } from '../../api/assistant-card-types';

/** Cartão de um tipo, já estreitado pelo `kind`. */
export type CardOf<K extends AnswerCard['kind']> = Extract<
  AnswerCard,
  { kind: K }
>;

/** Datas de "Outro período…", como o backend recebe. */
export interface PeriodInput {
  de: string;
  ate: string;
}

/**
 * Clique numa opção do cartão `cardIndex` da mensagem (refino, incluir, lembrar). Verdadeiro quando deu certo
 * (o "Lembrar que…" vira "Lembrado").
 */
export type OptionHandler = (
  cardIndex: number,
  option: AnswerOption,
  periodo?: PeriodInput,
) => Promise<boolean>;

/** O que todo cartão com botão recebe: onde está na mensagem, o clique, se há resposta correndo e hoje. */
export interface CardActions {
  index: number;
  onOption: OptionHandler;
  busy: boolean;
  /** Hoje (`AAAA-MM-DD`): botão relativo de outro dia mostra as datas. */
  today: string;
  /** "Fixar" como pergunta salva; ausente na resposta que ainda chega. */
  onPin?: (cardIndex: number) => Promise<boolean>;
}
