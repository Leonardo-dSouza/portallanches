// Partes puras da avaliação: nota das ferramentas, soma de tokens, custo e as linhas impressas.
import type { ModelPricing } from '../../src/assistant/constants/model-prices.js';
import type { TokenUsage } from '../../src/assistant/contracts/token-usage.js';
import { runCostMicroUsd } from '../../src/assistant/domain/run-cost.js';
import type { RunResult } from '../../src/assistant/runtime/assistant-runner.js';
import type { EvalQuestion } from './eval-questions.js';

export type ToolGrade = {
  ok: boolean;
  missing: string[];
  unexpected: string[];
};

export type EvalOutcome = {
  status: RunResult['status'];
  tools: string[];
  text: string;
  /** O texto do modelo quando a conferência de R$ o trocou pelo aviso. */
  originalText: string | null;
  /** Valores da resposta sem fonte, marcados "não conferido" (alvo da Etapa 1.5: ≤ 10% das respostas). */
  unverified: string[];
  errorCode: string | null;
  /** Status e tipo do erro do provedor (nunca a mensagem dele), para saber se o pedido foi recusado. */
  errorDetail: string | null;
  cards: number;
  usage: TokenUsage;
  costMicroUsd: number;
  durationMs: number;
};

const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/**
 * Confere as ferramentas chamadas: todas as esperadas apareceram; com `[]`, nenhuma; com `null`, tanto faz.
 *
 * @example gradeTools(['find_supply'], ['find_supply', 'get_stock_status']) // { ok: true, missing: [], unexpected: [] }
 */
export function gradeTools(
  expected: readonly string[] | null,
  called: readonly string[],
): ToolGrade {
  if (expected === null) return { ok: true, missing: [], unexpected: [] };
  const missing = expected.filter((name) => !called.includes(name));
  const unexpected = expected.length === 0 ? [...new Set(called)] : [];
  return {
    ok: missing.length === 0 && unexpected.length === 0,
    missing,
    unexpected,
  };
}

/**
 * Soma os tokens de vários passos (ou de várias perguntas).
 *
 * @example sumUsage([step1, step2]).inputTokens // step1.inputTokens + step2.inputTokens
 */
export function sumUsage(usages: readonly TokenUsage[]): TokenUsage {
  return usages.reduce(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens,
      outputTokens: total.outputTokens + usage.outputTokens,
      cacheReadTokens: total.cacheReadTokens + usage.cacheReadTokens,
      cacheWriteTokens: total.cacheWriteTokens + usage.cacheWriteTokens,
    }),
    NO_USAGE,
  );
}

/**
 * Micro-dólares em texto com 4 casas, como o Console mostra centavos de dólar.
 *
 * @example formatUsd(12_345) // 'US$ 0.0123'
 */
export function formatUsd(microUsd: number): string {
  return `US$ ${(microUsd / 1_000_000).toFixed(4)}`;
}

/**
 * Resultado de uma pergunta a partir do que o runner devolveu; o custo usa a mesma conta do registro.
 *
 * @example toOutcome(result, MODEL_PRICES['claude-haiku-5-5'], { cards: 1, durationMs: 4200 }).costMicroUsd // 700
 */
export function toOutcome(
  result: RunResult,
  pricing: ModelPricing,
  extra: { cards: number; durationMs: number },
): EvalOutcome {
  const { usages, toolCalls } = result.trace;
  const measured = {
    ...extra,
    status: result.status,
    tools: toolCalls.map((call) => call.name),
    usage: sumUsage(usages),
    costMicroUsd: runCostMicroUsd(pricing, usages),
  };
  if (result.status === 'FAILED') {
    return {
      ...measured,
      text: '',
      originalText: null,
      unverified: [],
      errorCode: result.code,
      errorDetail: result.detail,
    };
  }
  const { text, originalText, unverified } = result.answer;
  const done = { text, originalText, unverified };
  return { ...measured, ...done, errorCode: null, errorDetail: null };
}

function gradeLine(grade: ToolGrade): string {
  if (grade.ok) return 'ferramentas: ok';
  const parts = [
    grade.missing.length ? `faltou ${grade.missing.join(', ')}` : '',
    grade.unexpected.length
      ? `não devia chamar ${grade.unexpected.join(', ')}`
      : '',
  ];
  return `ferramentas: FALHOU (${parts.filter(Boolean).join('; ')})`;
}

function usageLine(outcome: EvalOutcome): string {
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } =
    outcome.usage;
  const seconds = (outcome.durationMs / 1000).toFixed(1);
  return `tokens: entrada ${inputTokens}, saída ${outputTokens}, cache lido ${cacheReadTokens}, cache escrito ${cacheWriteTokens}; ${formatUsd(outcome.costMicroUsd)}; ${seconds} s`;
}

function answerLines(outcome: EvalOutcome): string[] {
  if (outcome.status === 'FAILED')
    return [
      `ERRO: ${outcome.errorCode ?? 'aba fechada'} (${outcome.errorDetail})`,
    ];
  const lines = [`resposta: ${outcome.text}`];
  if (outcome.unverified.length) {
    lines.push(`não conferido: ${outcome.unverified.join('; ')}`);
  }
  if (outcome.originalText !== null) {
    lines.push(
      `TROCADA pelo aviso; o modelo tinha escrito: ${outcome.originalText}`,
    );
  }
  return lines;
}

/**
 * Bloco impresso de uma pergunta: pergunta, ferramentas (com a nota), resposta e tokens.
 *
 * @example outcomeLines(1, question, outcome)[0] // '[1] O que está abaixo do mínimo no estoque?'
 */
export function outcomeLines(
  index: number,
  item: EvalQuestion,
  outcome: EvalOutcome,
): string[] {
  const called = outcome.tools.length ? outcome.tools.join(' → ') : 'nenhuma';
  const cards = outcome.cards ? ` (+${outcome.cards} cartão)` : '';
  return [
    `[${index}] ${item.question}`,
    `chamadas: ${called}${cards}`,
    gradeLine(gradeTools(item.expectTools, outcome.tools)),
    ...(item.check ? [`conferir: ${item.check}`] : []),
    ...answerLines(outcome),
    usageLine(outcome),
  ];
}
