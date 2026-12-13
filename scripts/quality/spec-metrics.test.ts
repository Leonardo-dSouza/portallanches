// Testes das contagens por regex dos arquivos de teste.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addMetrics,
  isSpecPath,
  measureSpec,
  NO_METRICS,
} from './spec-metrics.ts';

const SPEC = `
describe('soma', () => {
  it('soma dois', () => {
    expect(soma(1, 1)).toBe(2);
    expect.soft(soma(0, 0)).toBe(0);
  });
  test.each([[1, 2]])('soma %i', (a, b) => {
    expect(a + 1).toBe(b);
  });
  it.skip('ainda não', () => {});
  it.todo('depois');
});
`;

describe('measureSpec', () => {
  it('conta casos, asserts e testes desligados', () => {
    assert.deepEqual(measureSpec(SPEC), {
      cases: 2,
      assertions: 3,
      disabled: 2,
      focused: 0,
    });
  });

  it('não confunde regex.test( nem edit( com caso de teste', () => {
    const text =
      "it('valida', () => { expect(/a/.test('a')).toBe(true); edit(1); });";
    assert.deepEqual(measureSpec(text), {
      cases: 1,
      assertions: 1,
      disabled: 0,
      focused: 0,
    });
  });

  it('acha .only em it, test e describe', () => {
    const text =
      "describe.only('x', () => { it.only('a', () => {}); test.only('b', () => {}); });";
    assert.equal(measureSpec(text).focused, 3);
  });
});

describe('isSpecPath', () => {
  it('aceita spec, e2e-spec e test; recusa fixture e código', () => {
    assert.equal(isSpecPath('src/cash/OrderLines.spec.tsx'), true);
    assert.equal(isSpecPath('test/app.e2e-spec.ts'), true);
    assert.equal(isSpecPath('scripts/quality/ratchet.test.ts'), true);
    assert.equal(isSpecPath('src/orders/order-fakes.fixture.ts'), false);
    assert.equal(isSpecPath('src/orders/order.service.ts'), false);
  });
});

describe('addMetrics', () => {
  it('soma campo a campo', () => {
    const one = { cases: 1, assertions: 2, disabled: 0, focused: 1 };
    assert.deepEqual(addMetrics(addMetrics(NO_METRICS, one), one), {
      cases: 2,
      assertions: 4,
      disabled: 0,
      focused: 2,
    });
  });
});
