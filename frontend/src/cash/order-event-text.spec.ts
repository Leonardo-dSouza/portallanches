import { describe, expect, it } from 'vitest';
import type { OrderEvent, OrderSnapshot } from '../api/order-event-types';
import type { PaymentMethod } from '../api/types';
import { eventText } from './order-event-text';

const METHODS = [
  { id: 1, name: 'PIX' },
  { id: 2, name: 'Dinheiro' },
  { id: 3, name: 'Maquininha Ton' },
] as PaymentMethod[];

const SNAPSHOT: OrderSnapshot = {
  amount: '35.60',
  paymentMethodId: 2,
  paymentMode: null,
  items: '2× X Salada',
};

const event = (
  details: OrderEvent['details'],
  fields: Partial<OrderEvent> = {},
): OrderEvent => ({
  id: 1,
  at: '2026-09-22T23:41:00Z',
  userRole: 'CAIXA',
  managerAuthorized: false,
  managerName: null,
  details,
  ...fields,
});

describe('eventText', () => {
  it('lançado: valor, forma e itens', () => {
    expect(
      eventText(event({ kind: 'CREATED', order: SNAPSHOT }), METHODS),
    ).toBe('Lançado: R$ 35,60 · Dinheiro · 2× X Salada (caixa)');
  });

  it('histórico mostra as partes quando o snapshot tiver paymentParts', () => {
    const splitSnapshot: OrderSnapshot = {
      amount: '50.00',
      paymentMethodId: 1,
      paymentMode: null,
      items: '1× X Salada',
      paymentParts: [
        { paymentMethodId: 1, paymentMode: null, amount: '20.00' },
        { paymentMethodId: 2, paymentMode: null, amount: '30.00' },
      ],
    };
    expect(
      eventText(event({ kind: 'CREATED', order: splitSnapshot }), METHODS),
    ).toBe(
      'Lançado: R$ 50,00 · PIX R$ 20,00 + Dinheiro R$ 30,00 · 1× X Salada (caixa)',
    );
  });

  it('alterado: só o que mudou, e a senha do admin quando usada', () => {
    const after = {
      ...SNAPSHOT,
      amount: '17.80',
      paymentMethodId: 3,
      paymentMode: 'PIX' as const,
    };
    const text = eventText(
      event(
        { kind: 'EDITED', before: SNAPSHOT, after },
        { managerAuthorized: true },
      ),
      METHODS,
    );
    expect(text).toBe(
      'Alterado: valor R$ 35,60 → R$ 17,80 · pagamento Dinheiro → Maquininha Ton · PIX (caixa, com a senha do admin)',
    );
  });

  it('alterado com managerName mostra quem liberou', () => {
    const after = {
      ...SNAPSHOT,
      amount: '17.80',
      paymentMethodId: 3,
      paymentMode: 'PIX' as const,
    };
    const text = eventText(
      event(
        { kind: 'EDITED', before: SNAPSHOT, after },
        { managerAuthorized: true, managerName: 'Carlos' },
      ),
      METHODS,
    );
    expect(text).toBe(
      'Alterado: valor R$ 35,60 → R$ 17,80 · pagamento Dinheiro → Maquininha Ton · PIX (caixa, liberado por Carlos)',
    );
  });

  it('alterado com item novo: só o que entrou, sem repetir a lista (2026-11-10)', () => {
    const before = {
      ...SNAPSHOT,
      amount: '86.90',
      paymentMethodId: null,
      items: '1× Hot Bacon, 1× X Salada (Pão Gergelim)',
    };
    const after = {
      ...before,
      amount: '94.90',
      items: '1× Hot Bacon, 1× X Salada (Pão Gergelim), 1× Coca Cola 600ml',
    };
    expect(
      eventText(
        event({ kind: 'EDITED', before, after }, { userRole: 'ADMIN' }),
        METHODS,
      ),
    ).toBe(
      'Alterado: entrou 1× Coca Cola 600ml · valor R$ 86,90 → R$ 94,90 (admin)',
    );
  });

  it('status, cancelado (com o motivo) e desfeito pelo admin', () => {
    expect(
      eventText(
        event({ kind: 'STATUS', from: 'PREPARING', to: 'OUT_FOR_DELIVERY' }),
        METHODS,
      ),
    ).toBe('Em preparo → Saiu (caixa)');
    expect(
      eventText(
        event({ kind: 'CANCELED', reason: 'Cliente desistiu' }),
        METHODS,
      ),
    ).toBe('Cancelado: Cliente desistiu (caixa)');
    expect(
      eventText(event({ kind: 'RESTORED' }, { userRole: 'ADMIN' }), METHODS),
    ).toBe('Cancelamento desfeito (admin)');
  });

  it('"A pagar" quando não há forma', () => {
    const open = { ...SNAPSHOT, paymentMethodId: null };
    expect(
      eventText(event({ kind: 'CREATED', order: open }), METHODS),
    ).toContain('· A pagar ·');
  });

  it('fiado (2026-10-25): recebido com o adicional e a noite; estornado com o motivo; previsão remarcada', () => {
    const payment = {
      paymentId: 3,
      amount: '20.00',
      extra: '5.00',
      paymentMethodId: 1,
      paymentMode: null,
      businessDate: '2026-10-26',
    };
    expect(eventText(event({ kind: 'FIADO_PAYMENT', payment }), METHODS)).toBe(
      'Recebido do fiado: R$ 20,00 + adicional R$ 5,00 · PIX · noite de 26/10 (caixa)',
    );
    const plain = { ...payment, extra: '0.00' };
    expect(
      eventText(event({ kind: 'FIADO_PAYMENT', payment: plain }), METHODS),
    ).toBe('Recebido do fiado: R$ 20,00 · PIX · noite de 26/10 (caixa)');
    const canceled = event(
      {
        kind: 'FIADO_PAYMENT_CANCELED',
        payment: plain,
        reason: 'Lançou errado',
      },
      { managerAuthorized: true },
    );
    expect(eventText(canceled, METHODS)).toBe(
      'Recebimento estornado: R$ 20,00 · PIX · noite de 26/10 · Lançou errado (caixa, com a senha do admin)',
    );
    expect(
      eventText(
        event({ kind: 'FIADO_DUE_DATE', from: '2026-10-25', to: null }),
        METHODS,
      ),
    ).toBe('Pagar em: 25/10 → sem data (caixa)');
  });
});

describe('eventText: desconto (card 23)', () => {
  const discounted: OrderSnapshot = {
    ...SNAPSHOT,
    amount: '13.60',
    discount: { total: '22.00', reason: 'aniversário' },
  };

  it('lançado com desconto diz quanto, o motivo e quem liberou', () => {
    const created = event(
      { kind: 'CREATED', order: discounted },
      { managerAuthorized: true, managerName: 'Carlos' },
    );
    expect(eventText(created, METHODS)).toBe(
      'Lançado: R$ 13,60 · desconto R$ 22,00 (aniversário) · Dinheiro · 2× X Salada (caixa, liberado por Carlos)',
    );
  });

  it('alterado mostra o desconto de antes e o de depois', () => {
    const before = { ...discounted, discount: { total: '5.00', reason: null } };
    const removed = event({ kind: 'EDITED', before, after: SNAPSHOT });
    expect(eventText(removed, METHODS)).toContain('desconto R$ 5,00 → nenhum');
  });
});
