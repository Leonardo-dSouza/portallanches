import { describe, expect, it } from 'vitest';
import {
  packageGuesses,
  suggestSupplies,
  suppliesNamed,
} from './supply-suggestion.js';

const supply = (id: number, name: string, knownAs: string[] = []) => ({
  id,
  name,
  knownAs,
});
const CATALOG = [
  supply(1, 'Copo 300ml'),
  supply(2, 'Copo 500ml'),
  supply(3, 'Tampa 500ml'),
  supply(4, 'Guardanapo'),
  supply(5, 'Água com gás 500ml', ['Agua Min Fonte C/Gas']),
  supply(6, 'Água sem gás 500ml'),
  supply(7, 'Queijo', ['Mussarela Exemplo kg']),
];
const suggest = (description: string, limit = 3) =>
  suggestSupplies(description, CATALOG, limit);

describe('suggestSupplies', () => {
  it('o tamanho desempata o mesmo produto', () => {
    expect(suggest('COPO 500 ML LISO PP 50UN')[0]).toBe(2);
  });

  it('abreviação de 4 letras ou mais vale pelo começo da palavra', () => {
    expect(suggest('GUARD 24X22 C/50')).toEqual([4]);
  });

  it('aprende com o produto já ligado, mesmo com outro nome no cadastro', () => {
    expect(suggest('QJO MUSSARELA PECA')[0]).toBe(7);
    expect(suggest('AGUA MIN C/GAS 500ML')[0]).toBe(5);
  });

  it('sem palavra em comum não inventa sugestão', () => {
    expect(suggest('ESPONJA DE ACO')).toEqual([]);
    expect(suggest('***')).toEqual([]);
  });

  it('respeita o limite', () => {
    expect(suggest('COPO 500ML', 2)).toEqual([2, 1]);
  });

  it('empate fica na ordem recebida', () => {
    const twins = [supply(9, 'Gelo'), supply(8, 'Gelo')];
    expect(suggestSupplies('GELO', twins, 2)).toEqual([9, 8]);
  });
});

describe('suppliesNamed', () => {
  const named = (text: string) => suppliesNamed(text, CATALOG);

  it('nome exato vem sozinho, sem ligar para acento, maiúscula e espaço no tamanho', () => {
    expect(named('AGUA COM GAS 500 ML')).toEqual([5]);
    expect(named('queijo')).toEqual([7]);
  });

  it('parte do nome traz todos os que servem', () => {
    expect(named('copo')).toEqual([1, 2]);
    expect(named('água')).toEqual([5, 6]);
  });

  it('"com" não vira "sem", e palavra a mais não serve', () => {
    expect(named('agua com gas')).toEqual([5]);
    expect(named('copo azul')).toEqual([]);
    expect(named('...')).toEqual([]);
  });
});

describe('packageGuesses', () => {
  const units = (description: string, packages: string[] = []) =>
    packageGuesses(description, {
      countUnit: 'un',
      packages: packages.map((quantity) => ({ quantity })),
    });
  const kilos = (description: string) =>
    packageGuesses(description, { countUnit: 'kg', packages: [] });

  it.each([
    ['COPO 500ML PP 50UN', ['50', '1']],
    ['GUARDANAPO 24X22 C/50', ['50', '1']],
    ['REFRI LATA C/ 12 UND', ['12', '1']],
    ['AGUA MIN C/GAS 500ML', ['1']],
    ['PAO 1UN', ['1']],
  ])('%s: %j', (description, expected) => {
    expect(units(description)).toEqual(expected);
  });

  it('a embalagem do cadastro entra antes do avulso, sem repetir e até 3', () => {
    expect(units('AGUA 500ML', ['12.000'])).toEqual(['12', '1']);
    expect(units('COPO 50UN', ['50', '100', '25'])).toEqual(['50', '100', '1']);
  });

  it('peso na descrição vira quilo; tamanho não vira unidade', () => {
    expect(kilos('BACON FATIADO 500G')).toEqual(['0.5', '1']);
    expect(kilos('GRANULADO 1,01 KG')).toEqual(['1.01', '1']);
    expect(units('LEITE EM PO 400G')).toEqual(['1']);
  });

  it('volume na descrição vira litro', () => {
    const litres = { countUnit: 'L', packages: [] };
    expect(packageGuesses('OLEO 900ML', litres)).toEqual(['0.9', '1']);
  });
});
