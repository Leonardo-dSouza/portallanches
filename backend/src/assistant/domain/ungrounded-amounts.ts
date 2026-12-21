// Conferência de "R$ sem fonte" (modelo da Lana/Camplana: número sem fonte não é fato). Cada valor em R$ da
// resposta tem de bater com um número das ferramentas deste turno, da pergunta ou da conversa. O modelo pode
// arredondar ("R$ 2 mi") e cortar centavos ("R$ 1.234"), nunca inventar ou fazer conta por conta própria.

/** Palavra de escala depois do número; a lookahead impede ler "mi" dentro de "mínimo". */
const SCALE = String.raw`(?:\s*(milh(?:ão|ao|ões|oes)|bilh(?:ão|ao|ões|oes)|mil|mi|bi)(?![\p{L}\d]))?`;
/** Valor em R$ escrito ("R$ 1.234,56", "R$ 2 mi"). */
export const AMOUNT_PATTERN = new RegExp(
  String.raw`R\$\s*(\d[\d.,]*)${SCALE}`,
  'giu',
);
const NUMBER_PATTERN = new RegExp(
  String.raw`(?<![\p{L}\d])(\d[\d.,]*)${SCALE}`,
  'giu',
);
const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;
const SCALES: Record<string, number> = {
  mil: 1e3,
  mi: 1e6,
  milhao: 1e6,
  milhoes: 1e6,
  bi: 1e9,
  bilhao: 1e9,
  bilhoes: 1e9,
};
const EPSILON = 1e-6;

export type GroundingEvidence = {
  toolOutputs: readonly unknown[];
  texts: readonly string[];
};

export type WrittenAmount = {
  text: string;
  /** Posição no texto e onde termina o trecho lido (para olhar o que vem depois). */
  index: number;
  end: number;
  value: number;
  /** Menor casa escrita: 0,01 em "R$ 36,90", 100 mil em "R$ 2,3 mi". */
  unit: number;
  /** Só sem centavos e sem escala ("R$ 1.234") o corte vale como arredondamento. */
  truncatable: boolean;
};

const stripTrailing = (text: string): string => text.replace(/[.,]+$/, '');

const scaleOf = (word: string | undefined): number =>
  word ? SCALES[word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')] : 1;

/** "1.234,56" e "12.50" → parte inteira e decimais; ponto seguido de 3 dígitos é milhar. */
function splitNumber(raw: string): { whole: string; fraction: string } {
  const text = stripTrailing(raw);
  const comma = text.lastIndexOf(',');
  if (comma >= 0) {
    return { whole: text.slice(0, comma), fraction: text.slice(comma + 1) };
  }
  const dot = text.lastIndexOf('.');
  const tail = text.slice(dot + 1);
  if (dot < 0 || tail.length === 3) return { whole: text, fraction: '' };
  return { whole: text.slice(0, dot), fraction: tail };
}

function readAmount(match: RegExpMatchArray): WrittenAmount {
  const { whole, fraction } = splitNumber(match[1]);
  const scale = scaleOf(match[2]);
  const digits = `${whole.replace(/[.,]/g, '')}.${fraction || '0'}`;
  const index = match.index ?? 0;
  return {
    text: stripTrailing(match[0].trim()),
    index,
    end: index + match[0].length,
    value: Number(digits) * scale,
    unit: 10 ** -fraction.length * scale,
    truncatable: scale === 1 && fraction.length === 0,
  };
}

function numbersInJson(value: unknown): number[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [value] : [];
  if (typeof value === 'string') {
    return NUMERIC_STRING.test(value.trim()) ? [Number(value)] : [];
  }
  if (Array.isArray(value)) return value.flatMap(numbersInJson);
  if (value && typeof value === 'object') {
    return Object.values(value).flatMap(numbersInJson);
  }
  return [];
}

/**
 * Números escritos no texto, com ou sem R$ ("98", "1.234,5", "2 mi").
 *
 * @example readNumbers('Vendeu 98 Cocas')[0].value // 98
 */
export function readNumbers(text: string): WrittenAmount[] {
  return [...text.matchAll(NUMBER_PATTERN)].map(readAmount);
}

/**
 * Valores em R$ escritos no texto.
 *
 * @example readAmounts('Total R$ 7.183,50')[0].text // 'R$ 7.183,50'
 */
export function readAmounts(text: string): WrittenAmount[] {
  return [...text.matchAll(AMOUNT_PATTERN)].map(readAmount);
}

/**
 * Todos os números que as evidências sustentam: os do JSON das ferramentas e os escritos nos textos.
 *
 * @example groundedNumbers({ toolOutputs: [{ total: '12.50' }], texts: ['R$ 3,00'] }) // [12.5, 3]
 */
export function groundedNumbers(evidence: GroundingEvidence): number[] {
  return [
    ...evidence.toolOutputs.flatMap(numbersInJson),
    ...evidence.texts.flatMap((text) => readNumbers(text).map((n) => n.value)),
  ];
}

/**
 * O número escrito bate com o valor da fonte (arredondado à casa escrita). O sinal não conta: "-R$ 5,00" e
 * "saldo negativo de R$ 5,00" dizem o mesmo valor.
 *
 * @example isSupportedBy(readNumbers('R$ 1.234')[0], 1234.56) // true
 */
export function isSupportedBy(
  written: WrittenAmount,
  grounded: number,
): boolean {
  const target = Math.round(written.value / written.unit);
  const scaled = Math.abs(grounded) / written.unit;
  if (Math.round(scaled) === target) return true;
  return written.truncatable && Math.floor(scaled + EPSILON) === target;
}

/**
 * Valores em R$ da resposta que nenhum número das evidências sustenta (vazio = resposta pode ficar).
 *
 * @example ungroundedAmounts('margem de R$ 48,50', { toolOutputs: [{ margin: 12 }], texts: [] }) // ['R$ 48,50']
 */
export function ungroundedAmounts(
  answer: string,
  evidence: GroundingEvidence,
): string[] {
  const grounded = groundedNumbers(evidence);
  return readAmounts(answer)
    .filter(
      (written) => !grounded.some((value) => isSupportedBy(written, value)),
    )
    .map((written) => written.text);
}
