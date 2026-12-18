import { snapStreet, toStreetKey } from './street-key';

describe('toStreetKey', () => {
  it.each([
    [' R. São João ', 'sao joao'],
    ['r joão', 'joao'],
    ['Av. Brasil', 'avenida brasil'],
    ['tv   Sete', 'travessa sete'],
    ['Rua Laranjeiras', 'laranjeiras'],
  ])('%j vira %j', (typed, key) => {
    expect(toStreetKey(typed)).toBe(key);
  });

  it('não confunde nome que só começa com "r"', () => {
    expect(toStreetKey('Rosas')).toBe('rosas');
    expect(toStreetKey('Ruas Novas')).toBe('ruas novas');
  });

  it('com e sem "Rua" é a mesma rua; avenida não', () => {
    expect(toStreetKey('Rua Cerejeira')).toBe(toStreetKey('cerejeira'));
    expect(toStreetKey('Av. Brasil')).not.toBe(toStreetKey('Brasil'));
  });
});

describe('snapStreet', () => {
  const known = ['Rua Laranjeiras', 'Avenida Brasil'];

  it('usa a grafia cadastrada quando é a mesma rua', () => {
    expect(snapStreet('r. laranjeiras', known)).toBe('Rua Laranjeiras');
    expect(snapStreet('AV BRASIL', known)).toBe('Avenida Brasil');
  });

  it('sem o "Rua" acha a rua cadastrada com ele, e o contrário', () => {
    expect(
      snapStreet('maria de andrade vieira', ['Rua Maria de Andrade Vieira']),
    ).toBe('Rua Maria de Andrade Vieira');
    expect(snapStreet('Rua Panacéia', ['Panacéia'])).toBe('Panacéia');
  });

  it('rua nova fica como digitada, sem espaços nas pontas', () => {
    expect(snapStreet('  Rua Nova ', known)).toBe('Rua Nova');
  });
});
