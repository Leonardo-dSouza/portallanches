// Toolkit real (todas as ferramentas, schemas, validação) sobre os fakes das portas: para specs do toolkit e do runner.
import {
  FakeAnalytics,
  FakeConsumptionSource,
  FakeCostSheet,
  FakeOpenFiado,
  FakePeriodReports,
  FakePriceHistory,
  FakeStock,
  TODAY,
} from '../tools/tool-fakes.fixture.js';
import { FakeProductRecords } from '../tools/product-fakes.fixture.js';
import {
  FakeSupplyCatalog,
  SUPPLY_CATALOG,
} from '../tools/supply-fakes.fixture.js';
import type { AliasReader } from '../tools/tool-reads.js';
import type { AssistantToolkit } from './assistant-toolkit.js';
import { buildAssistantToolkit } from './tool-catalog.js';

const HISTORY = {
  openNights: ['2026-12-11'],
  lines: [
    {
      businessDate: '2026-12-11',
      productId: 1,
      quantity: 30,
      removedSupplyIds: [],
    },
  ],
};

/**
 * As ferramentas de verdade, lendo dos `Fake*`.
 *
 * @example await fakeToolkit({ aliases }).run('get_stock_status', { filtro: 'todos', busca: 'pão' }, OWNER_CONTEXT)
 */
export function fakeToolkit(
  options: { aliases?: AliasReader; today?: () => string } = {},
): AssistantToolkit {
  const { aliases, today = () => TODAY } = options;
  return buildAssistantToolkit({
    analytics: new FakeAnalytics(),
    reports: new FakePeriodReports(),
    costs: new FakeCostSheet(),
    stock: new FakeStock(),
    purchases: new FakePriceHistory(),
    fiado: new FakeOpenFiado(),
    consumption: new FakeConsumptionSource(HISTORY),
    products: new FakeProductRecords({ firstSaleDate: '2026-09-12', aliases }),
    supplies: new FakeSupplyCatalog(SUPPLY_CATALOG, aliases),
    today,
  });
}
