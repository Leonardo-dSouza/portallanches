// Opções da avaliação: quais perguntas rodar e o teto de gasto da rodada (o crédito do mês é pequeno).
import { parseArgs } from 'node:util';

export type EvalOptions = {
  /** Números das perguntas (a partir de 1); nulo roda todas. */
  only: number[] | null;
  /** Para de perguntar quando o gasto da rodada chega aqui. */
  capMicroUsd: number;
  /** Pausa entre perguntas, para não bater no limite por minuto da conta. */
  pauseMs: number;
};

/** US$ 0,25 por rodada: dá umas 3 rodadas completas com folga (estimativa de US$ 0,05–0,10 cada). */
export const DEFAULT_CAP_USD = 0.25;
const DEFAULT_PAUSE_MS = 2_000;

function parseOnly(raw: string | undefined, total: number): number[] | null {
  if (raw === undefined) return null;
  const numbers = raw.split(',').map((part) => Number(part.trim()));
  const invalid = numbers.find(
    (n) => !Number.isInteger(n) || n < 1 || n > total,
  );
  if (invalid !== undefined) {
    throw new Error(
      `--so "${raw}": use números de 1 a ${total} separados por vírgula`,
    );
  }
  return numbers;
}

function parseCap(raw: string | undefined): number {
  const usd = raw === undefined ? DEFAULT_CAP_USD : Number(raw);
  if (!Number.isFinite(usd) || usd <= 0 || usd > 1) {
    throw new Error(
      `--teto-usd "${raw}": use um valor entre 0 e 1 (ex.: 0.25)`,
    );
  }
  return Math.round(usd * 1_000_000);
}

/**
 * Lê `--so 1,4` e `--teto-usd 0.10` da linha de comando.
 *
 * @example readEvalOptions(['--so', '1,4'], 20) // { only: [1, 4], capMicroUsd: 250000, pauseMs: 2000 }
 */
export function readEvalOptions(
  argv: readonly string[],
  total: number,
): EvalOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: { so: { type: 'string' }, 'teto-usd': { type: 'string' } },
  });
  return {
    only: parseOnly(values.so, total),
    capMicroUsd: parseCap(values['teto-usd']),
    pauseMs: DEFAULT_PAUSE_MS,
  };
}
