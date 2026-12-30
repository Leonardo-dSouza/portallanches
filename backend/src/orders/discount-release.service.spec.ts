import { FAKE_MANAGER_PIN } from '../auth/auth-fakes.fixture.js';
import { DiscountReleases } from './discount-releases.js';
import { ADMIN, build, CAIXA, EVENING } from './order-fakes.fixture.js';
import { OrderDiscountsController } from './order-discounts.controller.js';

const PURCHASED_AT = '2026-09-18T12:00:00.000Z';

function buildRelease() {
  const fakes = build();
  fakes.prices.paid.set(30, {
    paidPerUnit: '3.2917',
    purchasedAt: PURCHASED_AT,
  });
  const controller = new OrderDiscountsController(fakes.discounts);
  return { ...fakes, controller };
}

describe('POST /orders/discount-release', () => {
  it('com o código, dá a liberação e o último valor pago ao centavo', async () => {
    const { controller } = buildRelease();
    const view = await controller.release(CAIXA, {
      productIds: [60, 61],
      managerPassword: FAKE_MANAGER_PIN,
    });
    expect(view.costs).toEqual([
      { productId: 61, unitCost: '3.29', purchasedAt: PURCHASED_AT },
    ]);
    expect(view.expiresAt).toBe('2026-09-22T23:10:00.000Z');
  });

  it('sem o código, o caixa recebe 403 e nenhum custo é lido', async () => {
    const { controller, prices } = buildRelease();
    await expect(
      controller.release(CAIXA, { productIds: [61] }),
    ).rejects.toMatchObject({ response: { code: 'MANAGER_REQUIRED' } });
    await expect(
      controller.release(CAIXA, {
        productIds: [61],
        managerPassword: '000000',
      }),
    ).rejects.toMatchObject({ response: { code: 'MANAGER_DENIED' } });
    expect(prices.read).toEqual([]);
  });

  it('o admin entra direto', async () => {
    const { controller, manager } = buildRelease();
    const view = await controller.release(ADMIN, { productIds: [61] });
    expect(view.costs).toHaveLength(1);
    expect(manager.received).toEqual([]);
  });

  it('a liberação aberta dá o custo de um item novo sem digitar o código outra vez', async () => {
    const { controller, manager } = buildRelease();
    const first = await controller.release(CAIXA, {
      productIds: [60],
      managerPassword: FAKE_MANAGER_PIN,
    });
    const { releaseId } = first;
    const again = await controller.release(CAIXA, {
      productIds: [61],
      releaseId,
    });
    expect(again.releaseId).toBe(releaseId);
    expect(again.costs).toHaveLength(1);
    expect(manager.received).toHaveLength(1);
  });

  it('receita de vários insumos, sem receita e combo não têm preço de custo pronto', async () => {
    const { controller, prices, catalog } = buildRelease();
    const [can] = catalog.products.filter((product) => product.id === 61);
    const [component] = can.components;
    const mixed = [component, { ...component, supplyId: 31 }];
    catalog.products.push(
      { ...can, id: 90, components: mixed },
      { ...can, id: 91, components: [] },
      { ...can, id: 92, isBundle: true },
    );
    const view = await controller.release(ADMIN, { productIds: [90, 91, 92] });
    expect(prices.read).toEqual([[]]);
    expect(view.costs).toEqual([]);
  });
});

describe('DiscountReleases', () => {
  it('só serve ao login que pediu e só uma vez', () => {
    const releases = new DiscountReleases();
    const { id } = releases.open(CAIXA.id, ADMIN.id, EVENING);
    expect(releases.take(id, 99, EVENING)).toBeNull();
    expect(releases.take(id, CAIXA.id, EVENING)?.managerId).toBe(ADMIN.id);
    expect(releases.take(id, CAIXA.id, EVENING)).toBeNull();
  });

  it('id vazio ou desconhecido não abre nada', () => {
    const releases = new DiscountReleases();
    expect(releases.find(null, CAIXA.id, EVENING)).toBeNull();
    expect(releases.find('inventado', CAIXA.id, EVENING)).toBeNull();
  });
});
