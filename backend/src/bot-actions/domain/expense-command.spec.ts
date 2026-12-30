import { parseExpense, type ExpenseCommand } from './expense-command.js';

/** O comando achatado, para a tabela caber numa linha. */
function read(text: string) {
  const command = parseExpense(text);
  if (!command) return null;
  const { items, amount, discount, place } = command;
  const [item] = items;
  return [item.name, item.quantity, item.unit, amount, discount, place];
}

const _ = null;

describe('parseExpense', () => {
  it.each([
    ['gasto pão 35', ['pão', _, _, '35.00', _, _]],
    ['gastei 35 pão', ['pão', _, _, '35.00', _, _]],
    [
      'Gasto: gelo 20 no Mercado Exemplo',
      ['gelo', _, _, '20.00', _, 'Mercado Exemplo'],
    ],
    ['paguei 80 desconto 10 chapa', ['chapa', _, _, '80.00', '10.00', _]],
    [
      'gasto R$ 1.234,50 conserto na Oficina Exemplo',
      ['conserto', _, _, '1234.50', _, 'Oficina Exemplo'],
    ],
    [
      'comprei 2 caixas refrigerante 2 l 90 no Mercado Exemplo desconto 10',
      ['refrigerante 2 l', '2', 'caixas', '90.00', '10.00', 'Mercado Exemplo'],
    ],
    [
      'gasto conserto da chapa 180 na Oficina Exemplo desconto 20',
      ['conserto da chapa', _, _, '180.00', '20.00', 'Oficina Exemplo'],
    ],
    ['gasto pão na chapa 10', ['pão na chapa', _, _, '10.00', _, _]],
    ['gasto 3 pães 35', ['pães', '3', _, '35.00', _, _]],
    ['gasto pão', ['pão', _, _, _, _, _]],
    ['comprei 3 pães', ['pães', '3', _, _, _, _]],
    ['comprei 6 coca 2L', ['coca 2L', '6', _, _, _, _]],
    ['comprei 6 coca 2L por 60', ['coca 2L', '6', _, '60.00', _, _]],
    ['comprei 2kg de bacon 45,90', ['bacon', '2', 'kg', '45.90', _, _]],
    ['comprei 1,5 kg de bacon 45', ['bacon', '1.5', 'kg', '45.00', _, _]],
    ['comprei duas caixas de coca 90', ['coca', '2', 'caixas', '90.00', _, _]],
    ['gasto gelo 20 reais', ['gelo', _, _, '20.00', _, _]],
    ['gasto gelo 50 com 5 de desconto', ['gelo', _, _, '50.00', '5.00', _]],
    [
      'gasto gelo com R$ 5,50 de desconto 50',
      ['gelo', _, _, '50.00', '5.50', _],
    ],
    ['gasto detergente 12,5', ['detergente', _, _, '12.50', _, _]],
    ['gasto gás 120 no pix', ['gás', _, _, '120.00', _, _]],
    ['gastei 35 no Mercado Exemplo', ['', _, _, '35.00', _, 'Mercado Exemplo']],
    [
      'gasto gelo 20 no Mercado 24 Horas',
      ['gelo', _, _, '20.00', _, 'Mercado 24 Horas'],
    ],
    [
      'comprei pão no Mercado Exemplo 35',
      ['pão', _, _, '35.00', _, 'Mercado Exemplo'],
    ],
    ['comprei pão no Mercado Exemplo', ['pão', _, _, _, _, 'Mercado Exemplo']],
    ['gasto gelo 20 desconto 0', ['gelo', _, _, '20.00', _, _]],
    ['gasto', ['', _, _, _, _, _]],
    ['Quero lançar', ['', _, _, _, _, _]],
    ['quero lancar um gasto', ['', _, _, _, _, _]],
    ['lançar', ['', _, _, _, _, _]],
    ['Adicionar.', ['', _, _, _, _, _]],
    [
      'quero lançar gelo 20 no Mercado Exemplo',
      ['gelo', _, _, '20.00', _, 'Mercado Exemplo'],
    ],
    [
      'lançar uma compra de 6 coca 2L por 60',
      ['coca 2L', '6', _, '60.00', _, _],
    ],
  ])('%s', (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  it.each([
    'gastei quanto com pão?',
    'gasto pão 35?',
    'gastos do mês',
    'gasto do mês',
    'gasto total de hoje',
    'gasto de ontem',
    'gasto dia 29/12',
    'gasto hoje',
    'gastei ontem',
    'qual gasto foi maior',
    'quanto gastei',
    'compreias 3',
    'quero saber dos gastos',
    'lançar quanto?',
    'pão 35',
  ])('"%s" não é lançamento', (text) => {
    expect(parseExpense(text)).toBeNull();
  });

  it('"paguei" diz o que saiu do bolso; as outras, o valor cheio', () => {
    const isOf = (text: string): ExpenseCommand['amountIs'] | undefined =>
      parseExpense(text)?.amountIs;
    expect(isOf('paguei gás 120')).toBe('paid');
    expect(isOf('gastei gás 120')).toBe('full');
    expect(isOf('comprei gás 120')).toBe('full');
  });

  it('tira o dia do texto', () => {
    const command = parseExpense('gasto gelo 20 dia 30/12 no Mercado Exemplo');
    expect(command).toMatchObject({
      day: { day: 30, month: 12 },
      amount: '20.00',
      place: 'Mercado Exemplo',
    });
    expect(command?.items[0].name).toBe('gelo');
  });

  it.each([
    ['comprei coca ontem', 1, 'coca'],
    ['gastei hoje 35 com gelo', 0, 'gelo'],
    ['gasto gelo 20 anteontem no Mercado Exemplo', 2, 'gelo'],
    ['Ontem', null, null],
  ])('dia solto: "%s"', (text, nightsAgo, name) => {
    const command = parseExpense(text);
    expect(command?.day ?? null).toEqual(
      nightsAgo === null ? null : { nightsAgo },
    );
    expect(command?.items[0].name ?? null).toBe(name);
  });

  it('guarda o texto com a quantidade, para a descrição', () => {
    expect(parseExpense('gasto 3 pães 35')?.items[0].typed).toBe('3 pães');
  });

  it('desconto em porcentagem não é aceito calado', () => {
    for (const text of ['desconto 10%', 'com 10% de desconto'])
      expect(() => parseExpense(`gasto gelo 20 ${text}`)).toThrow(
        'Mande o desconto em reais',
      );
  });

  it('corta o lugar comprido', () => {
    const place = parseExpense(`gasto gelo 20 no ${'M'.repeat(90)}`)?.place;
    expect(place).toHaveLength(60);
  });
});
