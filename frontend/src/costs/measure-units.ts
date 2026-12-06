import {
  formatQuantity,
  fromMilli,
  multiplyQuantities,
  toApiQuantity,
  toMilli,
} from '../api/quantity';

/** Medida digitada na linha "Quantidade | Medida" (2026-12-05): g e ml viram kg e L. */
export type MeasureUnit = 'un' | 'kg' | 'g' | 'L' | 'ml';

/** Medidas de cada unidade do insumo: a própria primeiro, depois a pequena (mil vezes menor). */
const MEASURES_OF: Record<string, MeasureUnit[]> = {
  kg: ['kg', 'g'],
  L: ['L', 'ml'],
  un: ['un'],
};

const SMALL_MEASURES: ReadonlySet<MeasureUnit> = new Set(['g', 'ml']);

/**
 * Medidas que dá para escolher num insumo: kg ↔ g, L ↔ ml, un.
 *
 * @example measureOptions('kg') // ['kg', 'g']
 */
export function measureOptions(countUnit: string): MeasureUnit[] {
  return MEASURES_OF[countUnit] ?? ['un'];
}

/**
 * Quantidade digitada numa medida, na unidade do insumo; null se vazia, zero ou inválida. Gramas
 * e ml só inteiros: o banco guarda 3 casas (`Decimal(10,3)`), e 0,5 g seria 0,0005 kg.
 *
 * @example toCountQuantity('500', 'g') // '0.5'
 */
export function toCountQuantity(
  typed: string,
  measure: MeasureUnit,
): string | null {
  const quantity = toApiQuantity(typed);
  if (quantity === null || toMilli(quantity) === 0n) return null;
  if (!SMALL_MEASURES.has(measure)) return quantity;
  const milli = toMilli(quantity);
  if (milli % 1000n !== 0n) return null;
  return fromMilli(milli / 1000n);
}

/**
 * Como mostrar uma quantidade do insumo no campo: menos de 1 kg (ou 1 L) aparece em g (ou ml).
 *
 * @example displayMeasure('0.5', 'kg') // { typed: '500', measure: 'g' }
 */
export function displayMeasure(
  quantity: string,
  countUnit: string,
): { typed: string; measure: MeasureUnit } {
  const [own, small] = measureOptions(countUnit);
  const milli = toMilli(quantity);
  if (small && milli < 1000n) return { typed: String(milli), measure: small };
  return { typed: formatQuantity(fromMilli(milli)), measure: own };
}

/** Tamanho lido da descrição da nota, na medida em que veio escrito. */
export interface DescribedSize {
  quantity: string;
  measure: MeasureUnit;
}

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const SIZE_PATTERNS: Record<string, { unit: RegExp; perPack: RegExp }> = {
  kg: {
    perPack: new RegExp(String.raw`(\d+)\s*X\s*${NUMBER}\s*(KG|GR|G)\b`, 'i'),
    unit: new RegExp(String.raw`${NUMBER}\s*(KG|GR|G)\b`, 'i'),
  },
  L: {
    perPack: new RegExp(String.raw`(\d+)\s*X\s*${NUMBER}\s*(LT|L|ML)\b`, 'i'),
    unit: new RegExp(String.raw`${NUMBER}\s*(LT|L|ML)\b`, 'i'),
  },
};

const MEASURE_OF_TEXT: Record<string, MeasureUnit> = {
  KG: 'kg',
  GR: 'g',
  G: 'g',
  LT: 'L',
  L: 'L',
  ML: 'ml',
};

/** Peso ou volume: "100X13G" = 1300 g; "1,6kg" = 1,6 kg. */
function weightOrVolume(description: string, countUnit: string) {
  const patterns = SIZE_PATTERNS[countUnit];
  const pack = patterns.perPack.exec(description);
  if (pack) {
    const each = toApiQuantity(pack[2]);
    const total = each && multiplyQuantities(pack[1], each);
    const measure = MEASURE_OF_TEXT[pack[3].toUpperCase()];
    return total ? { quantity: total, measure } : null;
  }
  const single = patterns.unit.exec(description);
  if (!single) return null;
  const quantity = toApiQuantity(single[1]);
  const measure = MEASURE_OF_TEXT[single[2].toUpperCase()];
  return quantity ? { quantity, measure } : null;
}

/** Contagem: "144X7G", "100UN", "C/18", "C20", "PKC/12", "Cx36" (notas reais de 2026-11/12). */
const COUNT_PATTERNS = [
  /\b(\d+)\s*X\s*\d/i,
  /\b(\d+)\s*UN\b/i,
  /\b(?:C|PKC?|CX|FD)\s*\/?\s*(\d+)\b/i,
];

function packCount(description: string): DescribedSize | null {
  for (const pattern of COUNT_PATTERNS) {
    const match = pattern.exec(description);
    if (match) return { quantity: String(Number(match[1])), measure: 'un' };
  }
  return null;
}

/**
 * Tamanho da embalagem escrito na descrição da nota, para já vir preenchido ao ligar o item.
 * Sem tamanho reconhecível devolve null: nunca sugerir "1 kg" por engano.
 *
 * @example sizeFromDescription('HELLMANNS BAG 1,6kg', 'kg') // { quantity: '1.6', measure: 'kg' }
 */
export function sizeFromDescription(
  description: string,
  countUnit: string,
): DescribedSize | null {
  if (countUnit === 'un') return packCount(description);
  if (!SIZE_PATTERNS[countUnit]) return null;
  return weightOrVolume(description, countUnit);
}
