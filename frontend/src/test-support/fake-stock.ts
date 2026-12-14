import type { HttpMethod } from '../api/api-client';
import { fromMilli, toMilli } from '../api/quantity';
import type {
  AppSettings,
  SaleMenuItem,
  StockCountItem,
  StockItem,
  StockOutItem,
  Supply,
  SupplyMovementsReport,
  SupplySection,
  UserRole,
} from '../api/types';
import { asSeenBy } from './fake-costs';
import { savedInto } from './fake-lists';
import { assertNameFree } from './fake-payments';

/** O que as rotas de estoque e insumos do fake leem e trocam no `FakeApiClient`. */
export interface FakeStockStore {
  stockItems: StockItem[];
  stockOutItems?: StockOutItem[];
  saleMenus?: Record<string, SaleMenuItem[]>;
  settings?: AppSettings;
  stockMovementsReports: Map<number, SupplyMovementsReport>;
  supplies: Supply[];
  supplySections: SupplySection[];
  role: UserRole;
  takeId(): number;
}

type Body = Record<string, unknown>;

/** Um item do cardápio do dia com o saldo contado: o aviso de "restam N" sai do novo saldo. */
function recountMenuItem(
  item: SaleMenuItem,
  bySupply: Map<number, string>,
  warnBelow: number,
): void {
  const updated = item.stockSupplies.map((s) => ({
    ...s,
    available: bySupply.get(s.supplyId) ?? s.available,
  }));
  const units = Math.min(
    ...updated.map((s) => Number(toMilli(s.available) / toMilli(s.perUnit))),
  );
  // Como o back (2026-12-02): os insumos vêm sempre; só o stockLeft some com o saldo bom.
  item.stockLeft = units < warnBelow ? units : null;
  item.stockSupplies = updated.map((s) => ({
    ...s,
    available: fromMilli(toMilli(s.available)),
  }));
}

function updateSaleMenusAfterCount(
  store: FakeStockStore,
  counted: StockCountItem[],
): void {
  if (!store.saleMenus) return;
  const bySupply = new Map(counted.map((c) => [c.supplyId, c.quantity]));
  const warnBelow = store.settings?.lowStockWarning ?? 6;
  for (const item of Object.values(store.saleMenus).flat()) {
    if (!item.stockSupplies.some((s) => bySupply.has(s.supplyId))) continue;
    recountMenuItem(item, bySupply, warnBelow);
  }
}

export function fakeStockRoute(
  store: FakeStockStore,
  method: HttpMethod,
  path: string,
  body: Body,
  query: string,
): unknown {
  const key = `${method} ${path}`;
  if (key === 'GET /stock') return store.stockItems;
  const movements = /^\/stock\/supplies\/(\d+)\/movements$/.exec(path);
  if (method === 'GET' && movements)
    return handleStockMovements(store, Number(movements[1]), query);
  if (key === 'POST /stock/counts') {
    const items = (body.items ?? []) as StockCountItem[];
    if (store.stockOutItems) {
      store.stockOutItems = store.stockOutItems.filter((out) => {
        const counted = items.find((c) => c.supplyId === out.supplyId);
        if (!counted) return true;
        return Number(counted.quantity) < Number(out.needed);
      });
    }
    updateSaleMenusAfterCount(store, items);
    return undefined;
  }
  if (key === 'GET /supplies/sections') return store.supplySections;
  if (path.startsWith('/supplies')) {
    const id = Number(path.split('/')[2]);
    return supplyRoute(store, method, id, body);
  }
  return undefined;
}

function handleStockMovements(
  store: FakeStockStore,
  supplyId: number,
  query: string,
): SupplyMovementsReport {
  const report = store.stockMovementsReports.get(supplyId);
  const search = new URLSearchParams(query);
  const kind = search.get('kind');
  if (report) {
    const filtered = kind
      ? report.movements.filter((m) => m.kind === kind)
      : report.movements;
    return { ...report, movements: filtered };
  }
  const supply =
    store.supplies.find((s) => s.id === supplyId) ??
    store.stockItems.find((s) => s.supplyId === supplyId);
  return {
    supply: {
      id: supplyId,
      name: supply?.name ?? 'Insumo',
      countUnit: supply?.countUnit ?? 'un',
    },
    totals: { entered: '0', sold: '0', adjusted: '0' },
    movements: [],
  };
}

/** Insumos: lista, cadastro (nome repetido → 409) e edição, como `/supplies`. */
function supplyRoute(
  store: FakeStockStore,
  method: HttpMethod,
  id: number,
  body: Body,
): unknown {
  if (method === 'GET')
    return store.supplies.map((supply) => asSeenBy(store.role, supply));
  const others = store.supplies.filter((s) => s.id !== id);
  assertNameFree(
    others.map((s) => s.name),
    String(body.name),
  );
  const existing = store.supplies.find((s) => s.id === id);
  const supply: Supply = {
    ...(body as unknown as Omit<Supply, 'id'>),
    unitCost:
      body.unitCost !== undefined
        ? (body.unitCost as string | null)
        : (existing?.unitCost ?? null),
    id: method === 'PUT' ? id : store.takeId(),
  };
  store.supplies = savedInto(store.supplies, supply, method);
  return supply;
}
