// Textos do painel "Rastro": custo, tempo e tokens de uma execução e de cada passo.
import type { TraceStep, TraceView } from '../api/assistant-types';

type TraceRun = NonNullable<TraceView['run']>;

const COUNT = new Intl.NumberFormat('pt-BR');
const SECONDS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const DOLLARS = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

const seconds = (ms: number): string => `${SECONDS.format(ms / 1000)} s`;

/**
 * Cabeçalho da execução: modelo (ou "sem modelo" no clique), tempo e custo em dólar.
 *
 * @example runSummary(run) // 'claude-haiku-5-5 · 1,2 s · US$ 0,0012'
 */
export function runSummary(run: TraceRun): string {
  const who = run.provider === 'none' ? 'Sem modelo (clique)' : run.model;
  const time =
    run.durationMs === null ? 'em andamento' : seconds(run.durationMs);
  return `${who} · ${time} · US$ ${DOLLARS.format(run.costMicroUsd / 1_000_000)}`;
}

/**
 * Tokens da execução e quantos valores ficaram "não conferido".
 *
 * @example runTokens(run) // '1.000 tokens de entrada, 50 de saída, 0 do cache · 1 valor não conferido'
 */
export function runTokens(run: TraceRun): string {
  const tokens = `${COUNT.format(run.inputTokens)} tokens de entrada, ${COUNT.format(run.outputTokens)} de saída, ${COUNT.format(run.cachedTokens)} do cache`;
  const count = run.unverifiedCount;
  if (count === 0) return tokens;
  return `${tokens} · ${count} ${count === 1 ? 'valor não conferido' : 'valores não conferidos'}`;
}

/**
 * Uma linha por passo: o modelo com os tokens, ou a ferramenta com o resultado e o tempo.
 *
 * @example stepSummary(passoDaFerramenta) // 'get_fiado_totals · ok · 0,04 s'
 */
export function stepSummary(step: TraceStep): string {
  const time = seconds(step.durationMs);
  if (step.kind === 'MODEL') {
    return `Modelo · ${COUNT.format(step.inputTokens)} de entrada, ${COUNT.format(step.outputTokens)} de saída · ${time}`;
  }
  return `${step.tool ?? 'ferramenta'} · ${step.outcome ?? '?'} · ${time}`;
}

/**
 * Entrada ou saída de um passo, como JSON legível.
 *
 * @example stepJson({ clientes: 2 }) // '{\n  "clientes": 2\n}'
 */
export function stepJson(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? 'nada';
}
