// Testes do juiz do gate de integridade (puro: só números e textos).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SpecMetrics } from './spec-metrics.ts';
import {
  findRemovalReasons,
  judgeIntegrity,
  type IntegrityInput,
} from './test-integrity.ts';

const metrics = (
  cases: number,
  assertions: number,
  disabled = 0,
): SpecMetrics => ({
  cases,
  assertions,
  disabled,
  focused: 0,
});

const input = (overrides: Partial<IntegrityInput>): IntegrityInput => ({
  before: metrics(10, 20),
  after: metrics(10, 20),
  focusedFiles: [],
  removalReasons: [],
  ...overrides,
});

describe('judgeIntegrity', () => {
  it('passa quando nada caiu', () => {
    const result = judgeIntegrity(input({ after: metrics(12, 25) }));
    assert.equal(result.exitCode, 0);
    assert.match(result.lines[0], /casos 10 → 12, asserts 20 → 25/);
  });

  it('falha quando casos ou asserts caem', () => {
    const result = judgeIntegrity(input({ after: metrics(9, 18) }));
    assert.equal(result.exitCode, 1);
    assert.ok(result.lines.includes('casos de teste caíram: 10 → 9'));
    assert.ok(result.lines.includes('asserts caíram: 20 → 18'));
    assert.ok(result.lines.some((line) => line.includes('Testes-removidos')));
  });

  it('aceita a queda com trailer de motivo e mostra o motivo', () => {
    const result = judgeIntegrity(
      input({ after: metrics(5, 8), removalReasons: ['tela X saiu'] }),
    );
    assert.equal(result.exitCode, 0);
    assert.ok(result.lines.includes('Remoção declarada: tela X saiu'));
  });

  it('falha com .skip/.todo novos mesmo com trailer', () => {
    const result = judgeIntegrity(
      input({ after: metrics(10, 20, 1), removalReasons: ['x'] }),
    );
    assert.equal(result.exitCode, 1);
    assert.ok(result.lines.includes('.skip/.todo novos: 0 → 1'));
  });

  it('falha com .only e aponta o arquivo', () => {
    const result = judgeIntegrity(input({ focusedFiles: ['src/a.spec.ts'] }));
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.lines.some((line) => line.startsWith('src/a.spec.ts: .only')),
    );
  });
});

describe('findRemovalReasons', () => {
  it('lê o trailer de cada commit e ignora o resto', () => {
    const log =
      'feat: a\n\ncorpo\n\nfix: b\n\nTestes-removidos: importação saiu\n\nchore: c\nTestes-removidos:\n';
    assert.deepEqual(findRemovalReasons(log), ['importação saiu']);
  });
});
