// Conferência branda da Etapa 1.5 (spec, seção 7 e riscos 2 e 3): valor sem fonte não troca mais a resposta,
// vira marca "⚠ não conferido". Fonte = saídas das ferramentas desta execução, texto dos cartões gravados na
// janela e perguntas do dono; nunca o texto do modelo (um valor marcado numa resposta passaria limpo na seguinte).
import type { AnswerEvidence } from '../contracts/answer-parts.js';
import {
  AMOUNT_PATTERN,
  groundedNumbers,
  isSupportedBy,
  readAmounts,
  readNumbers,
  type WrittenAmount,
} from './ungrounded-amounts.js';

/** Datas dd/mm e dd/mm/aaaa: não são quantidade. */
const DATE_PATTERN = /(?<!\d)\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?!\d)/g;
/**
 * "4 semanas", "3 dias", "2 meses", "1 mês", "5 horas", "4 sextas", "2 últimos sábados": duração, não quantidade.
 */
const DURATION_AFTER =
  /^\s*(?:[uú]ltim[ao]s\s+)?(?:semanas?|dias?|m[eê]s(?:es)?|horas?|(?:segunda|ter[cç]a|quarta|quinta|sexta)s?(?:-feiras?)?|s[aá]bados?|domingos?)(?!\p{L})/iu;
const YEAR = /^20\d{2}$/;

/** Troca os trechos por espaços do mesmo tamanho: as posições do texto continuam valendo. */
const blank = (text: string, pattern: RegExp): string =>
  text.replace(pattern, (found) => ' '.repeat(found.length));

function isQuantity(written: WrittenAmount, masked: string): boolean {
  if (YEAR.test(written.text)) return false;
  return !DURATION_AFTER.test(masked.slice(written.end));
}

/** Quantidades do comentário (fora dos R$, datas, anos e durações). */
function writtenQuantities(text: string): WrittenAmount[] {
  const masked = blank(blank(text, AMOUNT_PATTERN), DATE_PATTERN);
  return readNumbers(masked).filter((written) => isQuantity(written, masked));
}

/**
 * Números que as evidências sustentam (saídas, cartões gravados e perguntas do dono).
 *
 * @example evidenceNumbers({ toolOutputs: [{ total: '12.50' }], cardTexts: [], questions: [] }) // [12.5]
 */
export function evidenceNumbers(evidence: AnswerEvidence): number[] {
  return groundedNumbers({
    toolOutputs: evidence.toolOutputs,
    texts: [...evidence.cardTexts, ...evidence.questions],
  });
}

/**
 * Valores da resposta sem fonte, como escritos, na ordem e sem repetição. R$ sempre; quantidade só quando a
 * resposta tem cartão (o comentário não pode contradizer a tabela).
 *
 * @example unverifiedValues('Vendeu 99 Cocas', { toolOutputs: [], cardTexts: ['Total — 98 un'], questions: [] }, true) // ['99']
 */
export function unverifiedValues(
  text: string,
  evidence: AnswerEvidence,
  hasCard: boolean,
): string[] {
  const grounded = evidenceNumbers(evidence);
  const written = [
    ...readAmounts(text),
    ...(hasCard ? writtenQuantities(text) : []),
  ];
  const unsupported = written
    .filter((value) => !grounded.some((n) => isSupportedBy(value, n)))
    .sort((a, b) => a.index - b.index)
    .map((value) => value.text);
  return [...new Set(unsupported)];
}
