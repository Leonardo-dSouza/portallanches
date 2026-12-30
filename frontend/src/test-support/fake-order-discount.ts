import type {
  DiscountChoiceInput,
  GivenDiscount,
  Order,
  OrderItem,
  OrderItemInput,
  ProductCost,
  UserRole,
} from '../api/types';
import { requireFakeManager } from './fake-manager';

interface FakeReleaseStore {
  role: UserRole;
  productCosts: ProductCost[];
  discountReleases: string[];
}

type Body = Record<string, unknown>;
type Choice = DiscountChoiceInput | null | undefined;

const cents = (money: string) => Math.round(Number(money) * 100);
const money = (value: number) => (value / 100).toFixed(2);

const grossOf = (item: OrderItem) =>
  [item, ...item.addons].reduce(
    (sum, line) => sum + line.quantity * cents(line.unitPrice),
    0,
  );

/** O que a escolha tira de `gross`; a taxa entra no "Fechar por" do pedido. */
function givenBy(
  choice: DiscountChoiceInput,
  gross: number,
  quantity: number,
  fee: number,
): GivenDiscount {
  const value = Number(choice.value ?? 0);
  const final = {
    GIFT: 0,
    COST: cents(String(value)) * quantity,
    CLOSE_AT: cents(String(value)) - fee,
    PERCENT: gross - Math.round((gross * value) / 100),
  }[choice.kind];
  return { kind: choice.kind, amount: money(gross - final) };
}

/** Ausente mantém o do pedido salvo; null tira. */
function resolved(
  choice: Choice,
  saved: GivenDiscount | null | undefined,
  given: (choice: DiscountChoiceInput) => GivenDiscount,
): GivenDiscount | null {
  if (choice === null) return null;
  return choice ? given(choice) : (saved ?? null);
}

/**
 * Os descontos do corpo nos itens e no pedido, como a API: primeiro os dos itens, depois o do
 * pedido todo. O fake não reparte o do pedido pelas linhas nem encolhe o salvo.
 *
 * @example applyFakeDiscounts(items, { items: [{ productId: 1, quantity: 1, discount: { kind: 'GIFT' } }] }, '0.00').discount?.total // '17.80'
 */
export function applyFakeDiscounts(
  priced: OrderItem[],
  body: Body,
  fee: string,
  before?: Order,
): Pick<Order, 'items' | 'discount'> {
  const inputs = (body.items ?? []) as OrderItemInput[];
  const items = priced.map((item, index) => {
    const saved = before?.items.find((i) => i.productId === item.productId);
    const own = resolved(inputs[index].discount, saved?.lineDiscount, (c) =>
      givenBy(c, grossOf(item), item.quantity, 0),
    );
    return own ? { ...item, discount: own.amount, lineDiscount: own } : item;
  });
  const fromItems = items.reduce((sum, i) => sum + cents(i.discount ?? '0'), 0);
  const net = items.reduce((sum, i) => sum + grossOf(i), 0) - fromItems;
  const own = resolved(body.discount as Choice, before?.discount?.own, (c) =>
    givenBy(c, net, 1, cents(fee)),
  );
  const total = fromItems + cents(own?.amount ?? '0');
  if (total === 0) return { items };
  const reason = (body.discountReason ?? null) as string | null;
  return { items, discount: { total: money(total), own, reason } };
}

const hasNewDiscount = (body: Body): boolean =>
  Boolean(body.discount) ||
  ((body.items ?? []) as OrderItemInput[]).some((i) => Boolean(i.discount));

/** Salvar com desconto novo gasta a liberação; sem ela, o caixa precisa do código. */
export function requireFakeRelease(store: FakeReleaseStore, body: Body): void {
  if (!hasNewDiscount(body)) return;
  const id = String(body.discountReleaseId);
  if (store.discountReleases.includes(id))
    store.discountReleases = store.discountReleases.filter((r) => r !== id);
  else requireFakeManager(store.role, body);
}

/**
 * `POST /orders/discount-release`: com o código (ou uma liberação aberta), os custos.
 *
 * @example fakeDiscountRelease(api, { productIds: [5], managerPassword: '135790' }).releaseId // 'liberacao-1'
 */
export function fakeDiscountRelease(store: FakeReleaseStore, body: Body) {
  const productIds = body.productIds as number[];
  let releaseId = String(body.releaseId);
  if (!store.discountReleases.includes(releaseId)) {
    requireFakeManager(store.role, body);
    releaseId = `liberacao-${store.discountReleases.length + 1}`;
    store.discountReleases = [...store.discountReleases, releaseId];
  }
  return {
    releaseId,
    expiresAt: '2026-09-22T23:51:00.000Z',
    costs: store.productCosts.filter((c) => productIds.includes(c.productId)),
  };
}
