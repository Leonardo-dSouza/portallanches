import { choiceButton, listRow } from './chat-choice.js';

describe('listRow', () => {
  it('nome curto só no título; comprido, cortado e inteiro na descrição', () => {
    expect(listRow('a:1', 'Gelo')).toEqual({ id: 'a:1', title: 'Gelo' });
    const name = 'Refrigerante de guaraná 2 litros';
    const { title, description } = listRow('a:1', name);
    expect(title).toBe('Refrigerante de guaraná…');
    expect(title.length).toBeLessThanOrEqual(24);
    expect(description).toBe(name);
  });

  it('descrição até 72 caracteres', () => {
    expect(listRow('a:1', 'x'.repeat(90)).description).toHaveLength(72);
  });
});

describe('choiceButton', () => {
  it('corta em 20 caracteres', () => {
    expect(choiceButton('a:1', 'Mercado Exemplo da Esquina').title).toBe(
      'Mercado Exemplo da…',
    );
  });
});
