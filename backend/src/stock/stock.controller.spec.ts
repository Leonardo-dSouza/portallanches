import { costKeysIn } from '../auth/cost-keys.fixture.js';
import { StockController } from './stock.controller.js';
import type { StockService } from './stock.service.js';
import type { SupplyMovementsReport } from './supply-movements.js';

/** Resposta de movimentações que o controller repassa. */
class RecordedMovements {
  async listMovements(
    supplyId: number,
    _query: { from?: string; to?: string; kind?: string },
  ): Promise<SupplyMovementsReport> {
    return {
      supply: { id: supplyId, name: 'Coca Cola 600ml', countUnit: 'un' },
      totals: { entered: '12', sold: '2', adjusted: '0' },
      movements: [
        {
          id: 1,
          kind: 'ENTRY',
          kindLabel: 'Entrada',
          quantity: '12',
          balanceAfter: '12',
          origin: null,
          link: null,
          createdByName: 'admin',
          createdAt: '2026-10-25T20:00:00.000Z',
        },
      ],
    };
  }
}

const controller = new StockController(
  new RecordedMovements() as unknown as StockService,
);

describe('StockController sem custo', () => {
  it('movimentações do insumo saem sem nenhum custo tanto para caixa quanto admin', async () => {
    const report = await controller.listMovements(
      7,
      '2026-10-01',
      '2026-10-31',
      'ENTRY',
    );
    expect(report.supply.id).toBe(7);
    expect(report.totals.entered).toBe('12');
    expect(report.movements[0].kindLabel).toBe('Entrada');
    expect(costKeysIn([report])).toEqual([]);
  });
});
