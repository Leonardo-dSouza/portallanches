// Juiz do gate de integridade dos testes (decisão de 2026-12-13: conta o total do app, então mover teste de
// arquivo passa). Barra a IA que "conserta" um teste apagando o teste ou desligando-o.
import type { SpecMetrics } from './spec-metrics.ts';

export type GateResult = { exitCode: 0 | 1; lines: string[] };

export type IntegrityInput = {
  /** Soma dos specs alterados, como estavam na base. */
  before: SpecMetrics;
  /** Soma dos mesmos specs agora. */
  after: SpecMetrics;
  /** Specs alterados que têm `.only`. */
  focusedFiles: string[];
  /** Motivos dados no trailer `Testes-removidos:` dos commits do intervalo. */
  removalReasons: string[];
};

const REMOVAL_TRAILER = /^Testes-removidos:[ \t]*(\S.*)$/gim;
const HEADER =
  'Integridade dos testes falhou (gate da refatoração, 2026-12-13):';

/**
 * Motivos do trailer `Testes-removidos: <motivo>` (feature apagada de propósito).
 *
 * @example findRemovalReasons('fix: x\n\nTestes-removidos: importação da planilha saiu'); // ['importação da planilha saiu']
 */
export function findRemovalReasons(log: string): string[] {
  return [...log.matchAll(REMOVAL_TRAILER)].map((match) => match[1].trim());
}

function describeLosses(input: IntegrityInput): string[] {
  const { before, after } = input;
  const losses: string[] = [];
  if (after.cases < before.cases)
    losses.push(`casos de teste caíram: ${before.cases} → ${after.cases}`);
  if (after.assertions < before.assertions) {
    losses.push(`asserts caíram: ${before.assertions} → ${after.assertions}`);
  }
  return losses;
}

function describeProblems(input: IntegrityInput): string[] {
  const focused = input.focusedFiles.map(
    (file) => `${file}: .only esquecido (esconde os outros testes)`,
  );
  const disabled =
    input.after.disabled > input.before.disabled
      ? [
          `.skip/.todo novos: ${input.before.disabled} → ${input.after.disabled}`,
        ]
      : [];
  const losses = input.removalReasons.length ? [] : describeLosses(input);
  const hint = losses.length
    ? [
        'Se a remoção é de propósito, ponha no commit o trailer "Testes-removidos: <motivo>".',
      ]
    : [];
  return [...focused, ...disabled, ...losses, ...hint];
}

/**
 * Falha com `.only`, com `.skip`/`.todo` a mais, ou com menos casos/asserts sem trailer de motivo.
 *
 * @example judgeIntegrity({ before, after, focusedFiles: [], removalReasons: [] });
 */
export function judgeIntegrity(input: IntegrityInput): GateResult {
  const summary = `Testes (specs alterados): casos ${input.before.cases} → ${input.after.cases}, asserts ${input.before.assertions} → ${input.after.assertions}.`;
  const problems = describeProblems(input);
  if (problems.length)
    return { exitCode: 1, lines: [HEADER, ...problems, summary] };
  const reasons = input.removalReasons.map(
    (reason) => `Remoção declarada: ${reason}`,
  );
  return { exitCode: 0, lines: [summary, ...reasons] };
}
