// Linhas novas ou alteradas de um `git diff -U0` (gate da cobertura do que mudou, 2026-12-13).
// O cabeçalho exige "b/" ou /dev/null: uma linha adicionada que comece com "++" não vira arquivo.

/** Arquivo (relativo ao app) → números das linhas novas ou alteradas, na versão atual. */
export type ChangedLines = Map<string, Set<number>>;

const FILE_HEADER = /^\+\+\+ (?:b\/(.+)|\/dev\/null)$/;
const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

function addRange(lines: Set<number>, start: number, count: number): void {
  for (let line = start; line < start + count; line += 1) lines.add(line);
}

function readDiffLine(
  line: string,
  changed: ChangedLines,
  current: Set<number> | undefined,
): Set<number> | undefined {
  const header = FILE_HEADER.exec(line);
  if (header) {
    if (!header[1]) return undefined;
    const lines = new Set<number>();
    changed.set(header[1], lines);
    return lines;
  }
  const hunk = HUNK.exec(line);
  if (hunk && current)
    addRange(current, Number(hunk[1]), Number(hunk[2] ?? '1'));
  return current;
}

/**
 * Lê o diff sem contexto; arquivo só com linhas apagadas entra com conjunto vazio, arquivo apagado não entra.
 *
 * @example parseChangedLines('+++ b/src/a.ts\n@@ -1,0 +2,3 @@\n').get('src/a.ts'); // Set {2, 3, 4}
 */
export function parseChangedLines(diff: string): ChangedLines {
  const changed: ChangedLines = new Map();
  let current: Set<number> | undefined;
  for (const line of diff.split('\n')) {
    current = readDiffLine(line, changed, current);
  }
  return changed;
}
