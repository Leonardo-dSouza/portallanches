import type {
  AnswerCard,
  CardDraft,
  CardSource,
} from '../contracts/answer-parts.js';

/**
 * Cartão a gravar: o corpo da ferramenta com a versão (risco 11), as opções e o passo que o gerou (o refino
 * refaz esse passo). Usado pelo runner e pelo caminho sem modelo (refino, pergunta salva).
 *
 * @example answerCardOf(draft, { runId: 7, stepIndex: 0 }).source // { runId: 7, stepIndex: 0 }
 */
export function answerCardOf(
  draft: CardDraft,
  source: CardSource | null,
): AnswerCard {
  return { ...draft.body, v: 1, options: draft.options, source };
}
