import { fromDbDate } from '../common/db-date.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { SupplyMovementsSource } from './stock-repository.js';
import type {
  RawStockCountRecord,
  RawStockMovementRecord,
} from './supply-movements.js';

const EXPENSE_SELECT = {
  id: true,
  closing: { select: { businessDate: true } },
  expenseType: { select: { name: true } },
} as const satisfies Prisma.ExpenseSelect;

const RAW_MOVEMENT_SELECT = {
  id: true,
  supplyId: true,
  lotId: true,
  kind: true,
  quantity: true,
  orderId: true,
  staffConsumptionId: true,
  createdById: true,
  createdAt: true,
  createdBy: { select: { name: true } },
  order: {
    select: {
      dayNumber: true,
      closing: { select: { businessDate: true } },
    },
  },
  staffConsumption: {
    select: {
      consumerName: true,
    },
  },
  lot: {
    select: {
      expenseItem: {
        select: { expense: { select: EXPENSE_SELECT } },
      },
      invoiceItem: {
        select: {
          invoice: {
            select: { expense: { select: EXPENSE_SELECT } },
          },
        },
      },
    },
  },
} as const satisfies Prisma.StockMovementSelect;

const RAW_COUNT_SELECT = {
  id: true,
  quantity: true,
  createdById: true,
  createdAt: true,
  createdBy: { select: { name: true } },
} as const satisfies Prisma.StockCountSelect;

type RawMovementRow = Prisma.StockMovementGetPayload<{
  select: typeof RAW_MOVEMENT_SELECT;
}>;

type RawCountRow = Prisma.StockCountGetPayload<{
  select: typeof RAW_COUNT_SELECT;
}>;

function toExpenseOrigin(row: RawMovementRow) {
  const expense =
    row.lot.expenseItem?.expense ??
    row.lot.invoiceItem?.invoice.expense ??
    null;
  if (!expense) return null;
  return {
    id: expense.id,
    expenseTypeName: expense.expenseType.name,
    businessDate: fromDbDate(expense.closing.businessDate),
  };
}

function toRawMovementRecord(row: RawMovementRow): RawStockMovementRecord {
  return {
    id: row.id,
    supplyId: row.supplyId,
    lotId: row.lotId,
    kind: row.kind,
    quantity: row.quantity.toString(),
    orderId: row.orderId,
    staffConsumptionId: row.staffConsumptionId,
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    createdAt: row.createdAt,
    order: row.order
      ? {
          dayNumber: row.order.dayNumber,
          businessDate: fromDbDate(row.order.closing.businessDate),
        }
      : null,
    staffConsumption: row.staffConsumption
      ? { consumerName: row.staffConsumption.consumerName }
      : null,
    expense: toExpenseOrigin(row),
  };
}

function toRawCountRecord(row: RawCountRow): RawStockCountRecord {
  return {
    id: row.id,
    quantity: row.quantity!.toString(),
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    createdAt: row.createdAt,
  };
}

/**
 * Busca os dados básicos do insumo, suas movimentações e contagens em ordem cronológica.
 *
 * @example await findSupplyMovementsSource(prisma, 42)
 */
export async function findSupplyMovementsSource(
  prisma: PrismaClient,
  supplyId: number,
): Promise<SupplyMovementsSource | null> {
  const supply = await prisma.supply.findUnique({
    where: { id: supplyId },
    select: { id: true, name: true, countUnit: true },
  });
  if (!supply) return null;
  const [movements, counts] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { supplyId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: RAW_MOVEMENT_SELECT,
    }),
    prisma.stockCount.findMany({
      where: { supplyId, status: 'COUNTED', quantity: { not: null } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: RAW_COUNT_SELECT,
    }),
  ]);
  return {
    supply,
    movements: movements.map(toRawMovementRecord),
    counts: counts.map(toRawCountRecord),
  };
}
