import {
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { FAKE_MANAGER_PIN } from '../auth/auth-fakes.fixture.js';
import { costKeysIn } from '../auth/cost-keys.fixture.js';
import { ADMIN, build, CAIXA, EVENING } from './order-fakes.fixture.js';
import { orderView } from './order-view.js';

// Card 23 (2026-12-30): 60 = Coca 600ml (R$ 7,00, sem composição), 61 = Guaraná lata (R$ 6,00, um insumo só).
const GIFT = { kind: 'GIFT' };
const COST = { kind: 'COST', value: '3.29' };
const coke = (discount?: unknown) => ({ productId: 60, quantity: 1, discount });
const guarana = (discount?: unknown) => ({
  productId: 61,
  quantity: 6,
  discount,
});
const counter = (items: unknown[], over: Record<string, unknown> = {}) => ({
  items,
  type: 'COUNTER',
  paymentMethodId: 1,
  ...over,
});
const PIN = { managerPassword: FAKE_MANAGER_PIN };

async function released(fakes: ReturnType<typeof build>) {
  const body = { productIds: [60, 61], ...PIN };
  const { releaseId } = await fakes.discounts.release(CAIXA, body);
  return { discountReleaseId: releaseId };
}

describe('OrderService: desconto no lançamento', () => {
  it('brinde e preço de custo no mesmo pedido, cada item com o seu', async () => {
    const fakes = build();
    const release = await released(fakes);
    const body = counter([coke(GIFT), guarana(COST)], release);
    const saved = await fakes.service.create(CAIXA, body);
    expect(saved.amount).toBe('19.74');
    expect(saved.discount?.total).toBe('23.26');
    expect(saved.items.map((item) => item.lineDiscount)).toEqual([
      { kind: 'GIFT', amount: '7.00' },
      { kind: 'COST', amount: '16.26' },
    ]);
  });

  it('o caixa sem código não dá desconto, nem nos primeiros minutos', async () => {
    const { service, orders } = build();
    const save = service.create(CAIXA, counter([coke(GIFT), guarana()]));
    await expect(save).rejects.toBeInstanceOf(ForbiddenException);
    expect(orders.records).toHaveLength(0);
  });

  it('o admin não precisa de liberação', async () => {
    const { service, manager } = build();
    const body = counter([guarana()], {
      discount: { kind: 'PERCENT', value: 10 },
    });
    const saved = await service.create(ADMIN, body);
    expect(saved.amount).toBe('32.40');
    expect(manager.received).toEqual([]);
  });

  it('o histórico guarda quem liberou, a soma e o motivo', async () => {
    const fakes = build();
    const release = await released(fakes);
    const over = { ...release, discountReason: 'amigo' };
    await fakes.service.create(CAIXA, counter([coke(GIFT), guarana()], over));
    expect(fakes.orders.events[0]).toMatchObject({
      managerAuthorized: true,
      managerUserId: ADMIN.id,
      details: {
        order: {
          discount: { total: '7.00', reason: 'amigo' },
          items: expect.stringContaining('(brinde)') as string,
        },
      },
    });
  });

  it('a resposta mostra o desconto ao caixa e nenhum custo do cadastro', async () => {
    const fakes = build();
    const release = await released(fakes);
    const body = counter([guarana(COST)], release);
    const view = orderView(await fakes.service.create(CAIXA, body));
    expect(view.items[0].lineDiscount?.amount).toBe('16.26');
    expect(costKeysIn(view)).toEqual([]);
  });

  it('o estoque baixa igual no brinde', async () => {
    const { service, orders } = build();
    await service.create(ADMIN, counter([guarana(GIFT)]));
    expect(orders.stockChanges[0]?.needs).toHaveLength(1);
  });

  it('a taxa do motoboy continua no brinde', async () => {
    const { service } = build();
    const saved = await service.create(ADMIN, {
      items: [guarana(GIFT)],
      type: 'DELIVERY',
      paymentMethodId: 1,
      customerId: 5,
    });
    expect([saved.amount, saved.deliveryFee]).toEqual(['3.00', '3.00']);
  });
});

describe('OrderService: a liberação', () => {
  it('é gasta ao salvar', async () => {
    const fakes = build();
    const release = await released(fakes);
    const body = counter([guarana(GIFT)], release);
    await fakes.service.create(CAIXA, body);
    await expect(fakes.service.create(CAIXA, body)).rejects.toMatchObject({
      response: { code: 'MANAGER_REQUIRED' },
    });
  });

  it('volta a valer quando o pedido não grava', async () => {
    const fakes = build();
    const release = await released(fakes);
    const body = counter([guarana(GIFT)], release);
    const outage = vi
      .spyOn(fakes.orders, 'create')
      .mockRejectedValueOnce(new Error('sem estoque'));
    await expect(fakes.service.create(CAIXA, body)).rejects.toThrow();
    outage.mockRestore();
    await expect(fakes.service.create(CAIXA, body)).resolves.toBeDefined();
  });

  it('vence em 10 minutos, e aí o código no corpo ainda libera', async () => {
    let now = EVENING;
    const fakes = build(() => now);
    const release = await released(fakes);
    now = new Date(EVENING.getTime() + 10 * 60_000);
    const body = counter([guarana(GIFT)], release);
    await expect(fakes.service.create(CAIXA, body)).rejects.toThrow();
    const saved = await fakes.service.create(CAIXA, { ...body, ...PIN });
    expect(saved.amount).toBe('0.00');
  });
});

describe('OrderService: pedido de R$ 0,00', () => {
  it('fica em Dinheiro, seja qual for a forma escolhida', async () => {
    const { service } = build();
    const saved = await service.create(ADMIN, counter([coke(GIFT)]));
    expect(saved).toMatchObject({ amount: '0.00', paymentMethodId: 2 });
  });

  it('a conta aberta zerada não fica A pagar', async () => {
    const { service } = build();
    const open = { paymentMethodId: null, counterName: 'Bia' };
    const saved = await service.create(ADMIN, counter([coke(GIFT)], open));
    expect(saved.paymentMethodId).toBe(2);
  });

  it('recusa fiado', async () => {
    const { service } = build();
    const fiado = { paymentMethodId: 4, customerId: 7 };
    await expect(
      service.create(ADMIN, counter([coke(GIFT)], fiado)),
    ).rejects.toThrow(/0\.00 não aceita fiado/);
  });

  it('sem Dinheiro ativo, avisa em vez de deixar sem forma', async () => {
    const { service, catalog } = build();
    catalog.cashActive = false;
    await expect(
      service.create(ADMIN, counter([coke(GIFT)])),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('OrderService: editar pedido com desconto', () => {
  async function savedOrder() {
    const fakes = build();
    const over = { discount: { kind: 'PERCENT', value: 10 } };
    const body = counter([coke(GIFT), guarana(COST)], over);
    const { id } = await fakes.service.create(ADMIN, body);
    return { ...fakes, id };
  }
  const KEEP = [
    { productId: 60, quantity: 1 },
    { productId: 61, quantity: 6 },
  ];

  it('sem os campos, mantém tudo e não pede código', async () => {
    const { service, id, manager } = await savedOrder();
    const saved = await service.replace(CAIXA, id, counter(KEEP));
    expect(saved.amount).toBe('17.77');
    expect(saved.discount?.own).toEqual({ kind: 'PERCENT', amount: '1.97' });
    expect(manager.received).toEqual([]);
  });

  it('tirar tudo volta ao preço cheio sem código', async () => {
    const { service, id } = await savedOrder();
    const none = KEEP.map((item) => ({ ...item, discount: null }));
    const body = counter(none, { discount: null });
    const saved = await service.replace(CAIXA, id, body);
    expect(saved.amount).toBe('43.00');
    expect(saved.discount).toBeUndefined();
  });

  it('desconto novo na edição pede a liberação e vai para o histórico', async () => {
    const fakes = await savedOrder();
    const items = [KEEP[0], { ...KEEP[1], discount: GIFT }];
    const body = counter(items, { discount: null });
    await expect(
      fakes.service.replace(CAIXA, fakes.id, body),
    ).rejects.toThrow();
    const release = await released(fakes);
    await fakes.service.replace(CAIXA, fakes.id, { ...body, ...release });
    expect(fakes.orders.events.at(-1)?.managerUserId).toBe(ADMIN.id);
  });

  it('trocar para iFood exige tirar o desconto antes', async () => {
    const { service, id, catalog } = await savedOrder();
    for (const product of catalog.products) product.ifoodPrice = '9.00';
    const ifood = { items: KEEP, type: 'IFOOD' };
    await expect(service.replace(ADMIN, id, ifood)).rejects.toThrow(
      /iFood.*não aceita desconto/,
    );
    const none = KEEP.map((item) => ({ ...item, discount: null }));
    const body = { ...ifood, items: none, discount: null };
    expect((await service.replace(ADMIN, id, body)).amount).toBe('63.00');
  });

  // Revisão do card 23: sem dizer qual linha era, a que ficou herdava o desconto da que saiu.
  describe('duas linhas do mesmo produto com descontos diferentes', () => {
    const one = (over: Record<string, unknown>) => ({
      productId: 61,
      quantity: 1,
      ...over,
    });
    async function giftAndCost() {
      const fakes = build();
      const items = [one({ discount: GIFT }), one({ discount: COST })];
      const { id } = await fakes.service.create(ADMIN, counter(items));
      return { ...fakes, id };
    }

    it('tirar o brinde deixa a outra a preço de custo', async () => {
      const { service, id } = await giftAndCost();
      const body = counter([one({ savedLine: 2 })]);
      const saved = await service.replace(CAIXA, id, body);
      expect(saved.items[0].lineDiscount).toEqual({
        kind: 'COST',
        amount: '2.71',
      });
    });

    it('trocar o desconto de uma não mexe no da outra', async () => {
      const { service, id } = await giftAndCost();
      const ten = { kind: 'PERCENT', value: 10 };
      const body = counter([one({ discount: ten }), one({ savedLine: 2 })]);
      const saved = await service.replace(ADMIN, id, body);
      expect(saved.items.map((item) => item.lineDiscount?.kind)).toEqual([
        'PERCENT',
        'COST',
      ]);
    });
  });
});
