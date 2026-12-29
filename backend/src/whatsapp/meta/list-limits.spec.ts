import type { ListRow, MessageList } from '../message-sender.js';
import { assertListFits } from './list-limits.js';

const listOf = (rows: ListRow[], button = 'Escolher'): MessageList => ({
  button,
  sections: [{ rows }],
});
const row = (change: Partial<ListRow> = {}): ListRow => ({
  id: 'a',
  title: 'Gás',
  ...change,
});

describe('assertListFits', () => {
  it('aceita o que está no limite', () => {
    const full = row({ title: 't'.repeat(24), description: 'd'.repeat(72) });
    expect(() =>
      assertListFits(listOf(Array(10).fill(full), 'b'.repeat(20))),
    ).not.toThrow();
  });

  it.each<[string, MessageList]>([
    ['11 linhas', listOf(Array(11).fill(row()))],
    ['0 linhas', listOf([])],
    ['botão de 21', listOf([row()], 'b'.repeat(21))],
    ['título de linha de 25', listOf([row({ title: 't'.repeat(25) })])],
    [
      'descrição de linha de 73',
      listOf([row({ description: 'd'.repeat(73) })]),
    ],
  ])('recusa %s, com o recebido e o esperado', (received, list) => {
    expect(() => assertListFits(list)).toThrow(received);
    expect(() => assertListFits(list)).toThrow('esperado');
  });

  it('conta as linhas de todas as seções juntas', () => {
    const section = { title: 'Lançar', rows: Array(6).fill(row()) };
    expect(() =>
      assertListFits({ button: 'Menu', sections: [section, section] }),
    ).toThrow('12 linhas');
  });

  it('recusa título de seção longo', () => {
    const sections = [{ title: 's'.repeat(25), rows: [row()] }];
    expect(() => assertListFits({ button: 'Menu', sections })).toThrow(
      'título de seção de 25',
    );
  });
});
