import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import type { LotBalance } from './fefo.js';
import type { StockCountItemInput } from './stock-input.js';
import type {
  CountPlanner,
  StockRepository,
  SupplyMovementsSource,
} from './stock-repository.js';
import type { StockLastMovement, SupplySnapshot } from './stock-status.js';
import { StockService } from './stock.service.js';
import type { RawStockMovementRecord } from './supply-movements.js';

const CAIXA: SessionUser = { id: 2, name: 'caixa', role: 'CAIXA' };

interface FakeSupply {
  id: number;
  name: string;
  active: boolean;
}

interface FakeLot {
  id: number;
  supplyId: number;
  remaining: string;
  expiresOn: string | null;
}

/** Estoque em memória: lotes com saldo e contagens gravadas, aplicando o planner real. */
class FakeStockRepository implements StockRepository {
  supplies: FakeSupply[] = [
    { id: 1, name: 'Refrigerante', active: true },
    { id: 2, name: 'Calabresa', active: false },
  ];
  lots: FakeLot[] = [];
  lastMovement: StockLastMovement | null = null;
  counts: StockCountItemInput[] = [];
  movements: RawStockMovementRecord[] = [];

  async listSnapshots(): Promise<SupplySnapshot[]> {
    return [
      {
        supplyId: 1,
        name: 'Refrigerante',
        sectionId: null,
        countUnit: 'un',
        minStock: '6',
        lots: this.balances(1),
        lastMovement: this.lastMovement,
        oversoldMilli: 0,
      },
    ];
  }

  async activeSupplyIds(ids: number[]): Promise<number[]> {
    return ids.filter((id) =>
      this.supplies.some((s) => s.id === id && s.active),
    );
  }

  async saveCounts(
    _userId: number,
    items: StockCountItemInput[],
    planner: CountPlanner,
  ): Promise<void> {
    for (const item of items) {
      this.counts.push(item);
      if (item.quantity !== null)
        this.apply(item.supplyId, planner, item.quantity);
    }
  }

  private apply(supplyId: number, planner: CountPlanner, quantity: string) {
    const plan = planner(this.balances(supplyId), toMilli(quantity));
    for (const take of plan.takes) {
      const lot = this.lots.find((l) => l.id === take.lotId)!;
      lot.remaining = fromMilli(toMilli(lot.remaining) - take.milli);
    }
  }

  private balances(supplyId: number): LotBalance[] {
    return this.lots
      .filter((l) => l.supplyId === supplyId)
      .map((l) => ({
        id: l.id,
        remainingMilli: toMilli(l.remaining),
        expiresOn: l.expiresOn,
      }));
  }

  async findSupplyMovements(
    supplyId: number,
  ): Promise<SupplyMovementsSource | null> {
    const supply = this.supplies.find((s) => s.id === supplyId);
    if (!supply) return null;
    return {
      supply: { id: supply.id, name: supply.name, countUnit: 'un' },
      movements: this.movements.filter((m) => m.supplyId === supplyId),
    };
  }
}

function build() {
  const stock = new FakeStockRepository();
  const clock = () => new Date('2026-09-26T01:30:00Z'); // 25/09 22h30 em Brasília
  return {
    service: new StockService(stock, clock, 'America/Sao_Paulo'),
    stock,
  };
}

describe('StockService', () => {
  it('contagem sobrescreve o saldo tirando do lote que vence primeiro', async () => {
    const { service, stock } = build();
    stock.lots.push(
      { id: 1, supplyId: 1, remaining: '6', expiresOn: '2026-10-15' },
      { id: 2, supplyId: 1, remaining: '6', expiresOn: '2026-09-30' },
    );
    await service.saveCounts(CAIXA, {
      items: [{ supplyId: 1, status: 'COUNTED', quantity: 8 }],
    });
    expect(stock.lots.map((l) => l.remaining)).toEqual(['6', '2']);
  });

  it('lista com a data de negócio no fuso da lanchonete', async () => {
    const { service, stock } = build();
    stock.lots.push({
      id: 1,
      supplyId: 1,
      remaining: '3',
      expiresOn: '2026-09-25',
    });
    const [item] = await service.list();
    // 22h30 do dia 25 em Brasília: vence hoje (alerta), ainda não vencido.
    expect(item.flags).toMatchObject({
      expired: false,
      expiringSoon: true,
      belowMin: true,
      outOfStock: false,
    });
  });

  it('contagem com insumo inativo não grava nada', async () => {
    const { service, stock } = build();
    await expect(
      service.saveCounts(CAIXA, {
        items: [
          { supplyId: 1, status: 'NOT_COUNTED' },
          { supplyId: 2, status: 'NEEDS_PURCHASE' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(stock.counts).toEqual([]);
  });

  it('lista movimentações de um insumo agrupadas por operação e com totais', async () => {
    const { service, stock } = build();
    stock.movements = [
      {
        id: 1,
        supplyId: 1,
        lotId: 10,
        kind: 'ENTRY',
        quantity: '12',
        orderId: null,
        staffConsumptionId: null,
        createdById: 1,
        createdByName: 'Admin',
        createdAt: new Date('2026-09-20T15:00:00Z'),
        order: null,
        staffConsumption: null,
        expense: null,
      },
      {
        id: 2,
        supplyId: 1,
        lotId: 10,
        kind: 'SALE',
        quantity: '-2',
        orderId: 7,
        staffConsumptionId: null,
        createdById: 2,
        createdByName: 'Caixa',
        createdAt: new Date('2026-09-25T20:00:00Z'),
        order: { dayNumber: 3, businessDate: '2026-09-25' },
        staffConsumption: null,
        expense: null,
      },
    ];

    const report = await service.listMovements(1, { from: '2026-09-20' });
    expect(report.supply.name).toBe('Refrigerante');
    expect(report.totals).toEqual({
      entered: '12',
      sold: '2',
      adjusted: '0',
    });
    expect(report.movements).toHaveLength(2);
    // Mais recente primeiro na lista:
    expect(report.movements[0].origin).toBe('Pedido #3 de 25/09');
    expect(report.movements[0].balanceAfter).toBe('10');
  });

  it('lança NotFoundException quando o insumo não existe ao listar movimentações', async () => {
    const { service } = build();
    await expect(service.listMovements(999, {})).rejects.toThrow(
      NotFoundException,
    );
  });
});
