// Contas que nenhuma ferramenta faz (Etapa 1.5, decisão 5): o modelo não soma de cabeça. Tudo em centavos
// inteiros; o resultado volta com a conta escrita para a tela e para a conferência de R$.
import { formatCents, toCents } from '../../common/money.js';
import type {
  CalcOperation,
  CalcTerm,
  CalcUnit,
} from '../contracts/answer-parts.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { brl, formatQuantity } from './card-format.js';

export type CalcInput = {
  operacao: CalcOperation;
  unidade: CalcUnit;
  /** 2 a 12 parcelas; percentual e razão, exatamente 2 (a de b, a por b). */
  parcelas: CalcTerm[];
};

export type CalcOutput = {
  operation: CalcOperation;
  unit: CalcUnit;
  terms: CalcTerm[];
  result: string;
  expression: string;
};

type Outcome = { result: string; expression: string };

const MINUS = '−';

/**
 * Valor como a unidade pede: R$ ou número.
 *
 * @example formatCalcValue('4943.40', 'reais') // 'R$ 4.943,40'
 */
export function formatCalcValue(value: string, unit: CalcUnit): string {
  return unit === 'reais' ? brl(value) : formatQuantity(value);
}

const roundHalfUp = (value: number): number =>
  Math.sign(value) * Math.round(Math.abs(value));

/** Subtração: o primeiro menos os outros; o sinal da parcela vale por cima. */
function signOf(input: CalcInput, index: number): number {
  const subtracted = input.operacao === 'subtracao' && index > 0;
  const negative = input.parcelas[index].sinal === '-';
  return (subtracted ? -1 : 1) * (negative ? -1 : 1);
}

function signedCents(input: CalcInput): number {
  return input.parcelas.reduce(
    (sum, term, index) => sum + signOf(input, index) * toCents(term.valor),
    0,
  );
}

function chain(input: CalcInput): string {
  return input.parcelas
    .map((term, index) => {
      const text = formatCalcValue(term.valor, input.unidade);
      const negative = signOf(input, index) < 0;
      if (index === 0) return negative ? `${MINUS}${text}` : text;
      return `${negative ? MINUS : '+'} ${text}`;
    })
    .join(' ');
}

function sum(input: CalcInput): Outcome {
  const result = formatCents(signedCents(input));
  const total = formatCalcValue(result, input.unidade);
  return { result, expression: `${chain(input)} = ${total}` };
}

function average(input: CalcInput): Outcome {
  const count = input.parcelas.length;
  const result = formatCents(roundHalfUp(signedCents(input) / count));
  const shown = formatCalcValue(result, input.unidade);
  return { result, expression: `(${chain(input)}) ÷ ${count} = ${shown}` };
}

/** As duas parcelas de percentual e razão; divisor zero é erro com a parcela. */
function pair(input: CalcInput): [CalcTerm, CalcTerm, number, number] {
  const { parcelas, operacao } = input;
  if (parcelas.length !== 2) {
    throw new ToolInputError(
      `${operacao} pede 2 parcelas (a e b), vieram ${parcelas.length}`,
    );
  }
  const [a, b] = parcelas;
  if (toCents(b.valor) === 0) {
    throw new ToolInputError(
      `Divisor zero em "${b.rotulo}" (${b.valor}): esperado um valor diferente de zero`,
    );
  }
  return [a, b, toCents(a.valor), toCents(b.valor)];
}

function percent(input: CalcInput): Outcome {
  const [a, b, top, bottom] = pair(input);
  const result = formatCents(roundHalfUp((top * 10_000) / bottom));
  const terms = `${formatCalcValue(a.valor, input.unidade)} ÷ ${formatCalcValue(b.valor, input.unidade)}`;
  return { result, expression: `${terms} × 100 = ${formatQuantity(result)}%` };
}

function ratio(input: CalcInput): Outcome {
  const [a, b, top, bottom] = pair(input);
  const result = formatCents(roundHalfUp((top * 100) / bottom));
  const terms = `${formatCalcValue(a.valor, input.unidade)} ÷ ${formatCalcValue(b.valor, input.unidade)}`;
  return { result, expression: `${terms} = ${formatQuantity(result)}` };
}

const OPERATIONS: Record<CalcOperation, (input: CalcInput) => Outcome> = {
  soma: sum,
  subtracao: sum,
  media: average,
  percentual: percent,
  razao: ratio,
};

/**
 * Faz a conta em centavos e escreve a expressão.
 *
 * @example calculate({ operacao: 'soma', unidade: 'reais', parcelas: [a, b] }).expression // 'R$ 4.943,40 + R$ 5.340,10 = R$ 10.283,50'
 */
export function calculate(input: CalcInput): CalcOutput {
  const outcome = OPERATIONS[input.operacao](input);
  return {
    operation: input.operacao,
    unit: input.unidade,
    terms: input.parcelas,
    ...outcome,
  };
}
