import { assistantContext } from './assistant-context.js';

describe('assistantContext', () => {
  it('dia da semana por extenso, data brasileira e ISO', () => {
    expect(assistantContext('2026-12-11')).toContain(
      'Hoje é sexta-feira, 11/12/2026 (2026-12-11).',
    );
    expect(assistantContext('2026-12-13')).toContain('domingo, 13/12/2026');
    expect(assistantContext('2026-12-15')).toContain('terça-feira');
  });
});
