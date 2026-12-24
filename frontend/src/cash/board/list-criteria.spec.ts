import type { FiadoDueOrder } from '../../api/fiado-types';
import type { Order } from '../../api/types';
import { orderFixture } from '../../test-support/order-fixture';
import {
  ALL_BOARD_ORDERS,
  matchesBoardList,
  matchesDueText,
  stageOptions,
  type BoardListCriteria,
} from './list-criteria';

const JOSE = orderFixture({
  id: 1,
  dayNumber: 15,
  customerName: 'José da Silva',
});
const OTHER = orderFixture({ id: 2, dayNumber: 150, customerName: 'Ana' });
const OUT = orderFixture({
  id: 3,
  dayNumber: 3,
  type: 'DELIVERY',
  status: 'OUT_FOR_DELIVERY',
  customerName: 'Silvana',
  paymentMethodId: 2,
});
const DONE = orderFixture({ id: 4, dayNumber: 4, status: 'DELIVERED' });
const CANCELED = orderFixture({
  id: 5,
  dayNumber: 5,
  customerName: 'José Cancelado',
  canceledAt: '2026-09-22T23:50:00Z',
});
const NIGHT = [JOSE, OTHER, OUT, DONE, CANCELED];

const found = (criteria: Partial<BoardListCriteria>): number[] =>
  NIGHT.filter((order: Order) =>
    matchesBoardList(order, { ...ALL_BOARD_ORDERS, ...criteria }),
  ).map((order) => order.id);

describe('matchesBoardList: texto', () => {
  it('nome por parte, sem acento nem maiúscula, com espaços nas pontas', () => {
    expect(found({ text: 'jose' })).toEqual([1]);
    expect(found({ text: '  SILVA ' })).toEqual([1, 3]);
  });

  it('"15" e "#15" acham só o #15, e não o #150', () => {
    expect(found({ text: '15' })).toEqual([1]);
    expect(found({ text: ' #15 ' })).toEqual([1]);
  });

  it('vazio mostra todos menos o cancelado', () => {
    expect(found({})).toEqual([1, 2, 3, 4]);
    expect(found({ text: '   ' })).toEqual([1, 2, 3, 4]);
  });

  it('soma com tipo, pagamento e etapa', () => {
    const { base } = ALL_BOARD_ORDERS;
    const text = 'silva';
    expect(found({ text, base: { ...base, type: 'DELIVERY' } })).toEqual([3]);
    expect(found({ text, base: { ...base, paymentMethodId: 1 } })).toEqual([1]);
    expect(found({ text, stage: 'dispatched' })).toEqual([3]);
  });
});

describe('matchesBoardList: etapa', () => {
  it('Despachado é a entrega em Saiu; Entregue não a inclui', () => {
    expect(found({ stage: 'preparing' })).toEqual([1, 2]);
    expect(found({ stage: 'dispatched' })).toEqual([3]);
    expect(found({ stage: 'delivered' })).toEqual([4]);
  });

  it('cancelado só aparece com Cancelado, também quando o texto combina', () => {
    expect(found({ stage: 'canceled' })).toEqual([5]);
    expect(found({ stage: 'canceled', text: 'ana' })).toEqual([]);
  });
});

describe('stageOptions', () => {
  it('as contagens somam o total sem cancelados', () => {
    const options = stageOptions(NIGHT);
    expect(options.map((o) => [o.label, o.count])).toEqual([
      ['Em preparo', 2],
      ['Despachado', 1],
      ['Entregue', 1],
      ['Cancelado', 1],
    ]);
  });
});

describe('matchesDueText', () => {
  const due = { customerName: 'João Caderneta', dayNumber: 7 } as FiadoDueOrder;

  it('o fiado de outra noite só pelo nome; o número dele é de outra noite', () => {
    expect(matchesDueText(due, 'joao')).toBe(true);
    expect(matchesDueText(due, '')).toBe(true);
    expect(matchesDueText(due, 'ana')).toBe(false);
    expect(matchesDueText(due, '7')).toBe(false);
  });
});
