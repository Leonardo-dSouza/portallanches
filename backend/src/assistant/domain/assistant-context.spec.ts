import { assistantContext } from './assistant-context.js';

describe('assistantContext', () => {
  it('dia da semana por extenso, data brasileira e ISO', () => {
    expect(assistantContext('2026-12-11')).toContain(
      'Hoje é sexta-feira, 11/12/2026 (2026-12-11).',
    );
    expect(assistantContext('2026-12-13')).toContain('domingo, 13/12/2026');
    expect(assistantContext('2026-12-15')).toContain('terça-feira');
  });

  it('no WhatsApp pede só o que foi perguntado; na aba não muda nada', () => {
    const onPhone = assistantContext('2026-12-11', 'WHATSAPP');

    expect(onPhone).toContain('Hoje é sexta-feira');
    expect(onPhone).toContain('só o que o dono perguntou');
    expect(onPhone).toContain('estoque, vendas ou preço de compra');
    expect(assistantContext('2026-12-11', 'TAB')).toBe(
      assistantContext('2026-12-11'),
    );
  });
});
