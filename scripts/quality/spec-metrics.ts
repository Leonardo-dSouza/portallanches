// Contagens de um arquivo de teste para o gate de integridade (refatoração de 2026-12-13, modelo do
// check-test-integrity do Stardust): por regex, sem rodar nada. O lookbehind evita `regex.test(` e `edit(`.
export type SpecMetrics = {
  /** `it(`/`test(` ativos, mais `it.each`/`test.each` (cada um conta 1). */
  cases: number;
  /** `expect(` e `expect.soft(`. */
  assertions: number;
  /** `.skip`/`.todo` em `it`, `test` ou `describe`. */
  disabled: number;
  /** `.only`: roda só aquele teste e esconde o resto. */
  focused: number;
};

export const NO_METRICS: SpecMetrics = {
  cases: 0,
  assertions: 0,
  disabled: 0,
  focused: 0,
};

const SPEC_PATH = /\.(?:e2e-spec|spec|test)\.[cm]?[jt]sx?$/;
const CASE = /(?<![\w.$])(?:it|test)(?:\.each\b|\s*\()/g;
const ASSERTION = /(?<![\w.$])expect(?:\.soft)?\s*\(/g;
const DISABLED = /(?<![\w.$])(?:it|test|describe)\.(?:skip|todo)\b/g;
const FOCUSED = /(?<![\w.$])(?:it|test|describe)\.only\b/g;

const countMatches = (content: string, pattern: RegExp): number =>
  content.match(pattern)?.length ?? 0;

/** @example isSpecPath('src/cash/OrderLines.spec.tsx'); // true */
export function isSpecPath(path: string): boolean {
  return SPEC_PATH.test(path);
}

/** @example measureSpec("it('soma', () => { expect(1).toBe(1); });"); // { cases: 1, assertions: 1, ... } */
export function measureSpec(content: string): SpecMetrics {
  return {
    cases: countMatches(content, CASE),
    assertions: countMatches(content, ASSERTION),
    disabled: countMatches(content, DISABLED),
    focused: countMatches(content, FOCUSED),
  };
}

/** @example addMetrics(NO_METRICS, measureSpec(text)); */
export function addMetrics(left: SpecMetrics, right: SpecMetrics): SpecMetrics {
  return {
    cases: left.cases + right.cases,
    assertions: left.assertions + right.assertions,
    disabled: left.disabled + right.disabled,
    focused: left.focused + right.focused,
  };
}
