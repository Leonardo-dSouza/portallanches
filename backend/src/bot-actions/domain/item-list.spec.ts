import { parseExpense } from './expense-command.js';

/** Os itens como `quantidade unidade nome = valor`, e o total. */
function read(text: string): (string | null)[] {
  const command = parseExpense(text);
  if (!command) return [];
  const items = command.items.map(({ quantity, unit, name, amount }) => {
    const counted = [quantity, unit, name].filter(Boolean).join(' ');
    return amount ? `${counted} = ${amount}` : counted;
  });
  return [...items, command.amount];
}

describe('vários itens numa mensagem', () => {
  it.each([
    [
      'comprei 6 coca 2L, 8 de 1L e 9 de 200ml no Mercado Exemplo',
      ['6 coca 2L', '8 coca 1L', '9 coca 200ml', null],
    ],
    [
      'comprei 6 coca 2L, 8 de 1L e 9 de 200ml 143',
      ['6 coca 2L', '8 coca 1L', '9 coca 200ml', '143.00'],
    ],
    [
      'comprei 6 coca 2L por 60, 8 de 1L por 56 e 9 de 200ml por 27',
      [
        '6 coca 2L = 60.00',
        '8 coca 1L = 56.00',
        '9 coca 200ml = 27.00',
        '143.00',
      ],
    ],
    [
      'comprei 6 coca 2L, 2 pão e 3 detergente 150',
      ['6 coca 2L', '2 pão', '3 detergente', '150.00'],
    ],
    [
      'comprei\n6 coca 2L\n2 pacotes de pão\ntotal 90,50',
      ['6 coca 2L', '2 pacotes pão', '90.50'],
    ],
    [
      'gasto gelo 20, carvão 15,50',
      ['gelo = 20.00', 'carvão = 15.50', '35.50'],
    ],
    ['gasto gelo, carvão, 35', ['gelo', 'carvão', '35.00']],
    ['comprei 6 coca 2L por 60, 2 pão', ['6 coca 2L', '2 pão', null]],
    ['comprei 6 coca 2L, 2 pão por 30', ['6 coca 2L', '2 pão', null]],
    [
      'comprei 1,5 kg de bacon, duas caixas de coca 2L 90',
      ['1.5 kg bacon', '2 caixas coca 2L', '90.00'],
    ],
    [
      'comprei 2 caixas de coca 2L e 3 fardos de 600ml',
      ['2 caixas coca 2L', '3 fardos coca 600ml', null],
    ],
    ['comprei 6 coca, 8 de 1L', ['6 coca', '8 coca 1L', null]],
    [
      'comprei 3 detergente 500 ml, 2 de 1 litro',
      ['3 detergente 500 ml', '2 detergente 1 litro', null],
    ],
    [
      'gasto copo, guardanapo e prato 50',
      ['copo', 'guardanapo e prato', '50.00'],
    ],
    ['gasto gelo, 20', ['gelo', '20.00']],
  ])('%s', (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  it('o lugar pode vir no meio, no fim ou depois do total', () => {
    const placeOf = (text: string) => parseExpense(text)?.place;
    expect(placeOf('comprei 6 coca 2L no Mercado Exemplo, 8 de 1L 116')).toBe(
      'Mercado Exemplo',
    );
    expect(placeOf('comprei 6 coca 2L, 8 de 1L 116 no Mercado Exemplo')).toBe(
      'Mercado Exemplo',
    );
    expect(read('comprei 6 coca 2L, 8 de 1L no Mercado Exemplo 116')).toEqual([
      '6 coca 2L',
      '8 coca 1L',
      '116.00',
    ]);
    expect(read('comprei 6 coca 2L no Mercado Exemplo, 8 de 1L 116')).toEqual([
      '6 coca 2L',
      '8 coca 1L',
      '116.00',
    ]);
  });

  it('o herdado guarda o nome inteiro para a descrição', () => {
    const command = parseExpense('comprei 6 coca 2L, 8 de 1L');
    expect(command?.items[1].typed).toBe('8 coca 1L');
  });

  it('"8 de 1L" sem item antes não inventa nome', () => {
    expect(read('comprei 8 de 1L, 2 pão')[0]).toBe('8 de 1L');
  });

  it('até 10 itens', () => {
    const list = (count: number) =>
      `comprei ${Array.from({ length: count }, (_, i) => `2 item${'x'.repeat(i)}`).join(', ')}`;
    expect(parseExpense(list(10))?.items).toHaveLength(10);
    expect(() => parseExpense(list(11))).toThrow('Recebi 11 itens');
  });
});
