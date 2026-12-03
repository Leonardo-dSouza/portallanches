import { fromMilli, toMilli } from '../common/quantity.js';
import type { StockMovementKind } from '../generated/prisma/client.js';
import {
  calculatePeriodTotals,
  filterMovements,
  parseMovementsQuery,
} from './supply-movements-query.js';

export { calculatePeriodTotals, filterMovements, parseMovementsQuery };

export type SupplyMovementKind = StockMovementKind | 'CHECK';

export type MovementLink =
  | { kind: 'order'; orderId: number; businessDate: string }
  | { kind: 'expense'; expenseId: number; businessDate: string };

export interface RawStockMovementRecord {
  id: number;
  supplyId: number;
  lotId: number;
  kind: StockMovementKind;
  quantity: string;
  orderId: number | null;
  staffConsumptionId: number | null;
  createdById: number;
  createdByName: string;
  createdAt: Date;
  order: {
    dayNumber: number;
    businessDate: string;
  } | null;
  staffConsumption: {
    consumerName: string;
  } | null;
  expense: {
    id: number;
    expenseTypeName: string;
    businessDate: string;
  } | null;
}

export interface RawStockCountRecord {
  id: number;
  quantity: string;
  createdById: number;
  createdByName: string;
  createdAt: Date;
}

export interface GroupedStockMovement {
  id: number;
  supplyId: number;
  kind: StockMovementKind;
  quantityMilli: number;
  orderId: number | null;
  staffConsumptionId: number | null;
  createdById: number;
  createdByName: string;
  createdAt: Date;
  order: {
    dayNumber: number;
    businessDate: string;
  } | null;
  staffConsumption: {
    consumerName: string;
  } | null;
  expense: {
    id: number;
    expenseTypeName: string;
    businessDate: string;
  } | null;
}

export interface StockMovementTotals {
  entered: string;
  sold: string;
  adjusted: string;
}

export interface SupplyMovementItem {
  id: number;
  kind: SupplyMovementKind;
  kindLabel: string;
  quantity: string;
  balanceAfter: string;
  origin: string | null;
  link: MovementLink | null;
  createdByName: string;
  createdAt: string;
}

export interface SupplyMovementsReport {
  supply: {
    id: number;
    name: string;
    countUnit: string;
  };
  totals: StockMovementTotals;
  movements: SupplyMovementItem[];
}

export interface StockMovementsQuery {
  from?: string;
  to?: string;
  kind?: SupplyMovementKind;
}

/** Converte quantidade com sinal ('-3', '2.5') para milésimos inteiros. */
export function signedMilliOf(quantity: string): number {
  const isNegative = quantity.startsWith('-');
  const unsigned = isNegative ? quantity.slice(1) : quantity;
  const milli = toMilli(unsigned);
  return isNegative ? -milli : milli;
}

/** Formata milésimos inteiros em texto com até 3 casas decimais e sinal negativo se < 0. */
export function signedQuantityFromMilli(milli: number): string {
  if (milli === 0) return '0';
  const abs = Math.abs(milli);
  const formatted = fromMilli(abs);
  return milli < 0 ? `-${formatted}` : formatted;
}

/** Nome amigável em português do tipo de movimento para a interface. */
export function kindToPortuguese(kind: SupplyMovementKind): string {
  switch (kind) {
    case 'ENTRY':
      return 'Entrada';
    case 'COUNT':
      return 'Contagem';
    case 'REVERSAL':
      return 'Estorno';
    case 'SALE':
      return 'Venda';
    case 'SALE_RETURN':
      return 'Devolução';
    case 'CHECK':
      return 'Conferência';
  }
}

// O Prisma grava o `createdAt` de cada linha na hora do insert: a mesma operação sai com
// milissegundos de diferença entre os lotes (2026-11-08, contagem 32 → 24 → 10 do pão de hot
// dog em 10,629 e 10,636 s). Por isso a mesma operação = linhas seguidas com a mesma chave e
// até 1 s entre uma e a próxima.
const SAME_OPERATION_GAP_MS = 1000;

function operationOwnerKey(row: RawStockMovementRecord): string {
  return [
    row.supplyId,
    row.kind,
    row.orderId ?? 'null',
    row.staffConsumptionId ?? 'null',
    row.expense?.id ?? 'null',
    row.createdById,
  ].join(':');
}

function continuesOperation(
  previous: RawStockMovementRecord | undefined,
  row: RawStockMovementRecord,
): boolean {
  if (!previous) return false;
  if (operationOwnerKey(previous) !== operationOwnerKey(row)) return false;
  const gap = row.createdAt.getTime() - previous.createdAt.getTime();
  return gap >= 0 && gap <= SAME_OPERATION_GAP_MS;
}

function startOperation(row: RawStockMovementRecord): GroupedStockMovement {
  const { lotId: _lotId, quantity, ...rest } = row;
  return { ...rest, quantityMilli: signedMilliOf(quantity) };
}

/**
 * Agrupa movimentações da mesma operação (mesmo insumo, tipo, pedido/consumo/gasto e autor,
 * em linhas seguidas com até 1 s entre elas), somando as quantidades de lotes diferentes.
 * As linhas chegam em ordem de `createdAt` e `id`.
 *
 * @example groupMovementsByOperation(rows) // venda FEFO de 2 lotes vira 1 linha
 */
/**
 * O gasto do lote só é a origem da entrada e do estorno dele. A venda, a devolução e a contagem
 * que mexem num lote de gasto continuam do pedido/da contagem (revisão de 2026-12-02: uma venda
 * FEFO em lotes de dois gastos virava duas linhas, e a contagem ganhava link de "Gasto #40").
 */
function withOwnExpenseOnly(
  row: RawStockMovementRecord,
): RawStockMovementRecord {
  const ownsExpense = row.kind === 'ENTRY' || row.kind === 'REVERSAL';
  return ownsExpense || row.expense === null ? row : { ...row, expense: null };
}

export function groupMovementsByOperation(
  rawRows: RawStockMovementRecord[],
): GroupedStockMovement[] {
  const groups: GroupedStockMovement[] = [];
  let previous: RawStockMovementRecord | undefined;
  for (const row of rawRows.map(withOwnExpenseOnly)) {
    const current = groups.at(-1);
    if (current && continuesOperation(previous, row))
      current.quantityMilli += signedMilliOf(row.quantity);
    else groups.push(startOperation(row));
    previous = row;
  }
  return groups;
}

function formatOrderOrigin(order: {
  dayNumber: number;
  businessDate: string;
}): string {
  const day = order.businessDate.slice(8, 10);
  const month = order.businessDate.slice(5, 7);
  return `Pedido #${order.dayNumber} de ${day}/${month}`;
}

/**
 * Rótulo descritivo da origem do movimento (pedido, consumo, gasto ou contagem antes → depois).
 *
 * @example originLabelOf(op, 8000, 6000) // 'Contagem 8 → 6'
 */
export function originLabelOf(
  op: GroupedStockMovement,
  balanceBeforeMilli: number,
  balanceAfterMilli: number,
): string | null {
  if (op.kind === 'COUNT') {
    const before = signedQuantityFromMilli(balanceBeforeMilli);
    const after = signedQuantityFromMilli(balanceAfterMilli);
    return `Contagem ${before} → ${after}`;
  }
  if (op.order) return formatOrderOrigin(op.order);
  if (op.orderId !== null) return `Pedido #${op.orderId}`;
  if (op.staffConsumption)
    return `Consumo — ${op.staffConsumption.consumerName}`;
  if (op.staffConsumptionId !== null) return 'Consumo interno';
  if (op.expense) return `Gasto · ${op.expense.expenseTypeName}`;
  return null;
}

function linkOf(op: GroupedStockMovement): MovementLink | null {
  if (op.orderId !== null && op.order) {
    return {
      kind: 'order',
      orderId: op.orderId,
      businessDate: op.order.businessDate,
    };
  }
  if (op.expense) {
    return {
      kind: 'expense',
      expenseId: op.expense.id,
      businessDate: op.expense.businessDate,
    };
  }
  return null;
}

function toMovementItem(
  op: GroupedStockMovement,
  balanceBeforeMilli: number,
  balanceAfterMilli: number,
): SupplyMovementItem {
  return {
    id: op.id,
    kind: op.kind,
    kindLabel: kindToPortuguese(op.kind),
    quantity: signedQuantityFromMilli(op.quantityMilli),
    balanceAfter: signedQuantityFromMilli(balanceAfterMilli),
    origin: originLabelOf(op, balanceBeforeMilli, balanceAfterMilli),
    link: linkOf(op),
    createdByName: op.createdByName,
    createdAt: op.createdAt.toISOString(),
  };
}

/**
 * Calcula o saldo acumulado de todo o histórico do insumo até cada operação.
 *
 * @example buildMovementHistory(groupedOperations)
 */
export function buildMovementHistory(
  grouped: GroupedStockMovement[],
): SupplyMovementItem[] {
  let runningBalanceMilli = 0;
  return grouped.map((op) => {
    const balanceBeforeMilli = runningBalanceMilli;
    runningBalanceMilli += op.quantityMilli;
    return toMovementItem(op, balanceBeforeMilli, runningBalanceMilli);
  });
}

function unmatchedCounts(
  grouped: GroupedStockMovement[],
  counts: RawStockCountRecord[],
): RawStockCountRecord[] {
  const countOps = grouped.filter((op) => op.kind === 'COUNT');
  const usedOps = new Set<number>();
  return counts.filter((count) => {
    const match = countOps.find(
      (op) =>
        !usedOps.has(op.id) &&
        op.createdById === count.createdById &&
        Math.abs(op.createdAt.getTime() - count.createdAt.getTime()) <=
          SAME_OPERATION_GAP_MS,
    );
    if (!match) return true;
    usedOps.add(match.id);
    return false;
  });
}

type TimelineNode =
  | {
      kind: 'movement';
      createdAt: Date;
      order: number;
      op: GroupedStockMovement;
    }
  | {
      kind: 'check';
      createdAt: Date;
      order: number;
      count: RawStockCountRecord;
    };

function buildTimeline(
  grouped: GroupedStockMovement[],
  counts: RawStockCountRecord[],
): { items: SupplyMovementItem[]; timestamps: Date[] } {
  const nodes: TimelineNode[] = [
    ...grouped.map((op, i) => ({
      kind: 'movement' as const,
      createdAt: op.createdAt,
      order: i,
      op,
    })),
    ...unmatchedCounts(grouped, counts).map((count, i) => ({
      kind: 'check' as const,
      createdAt: count.createdAt,
      order: i,
      count,
    })),
  ];
  nodes.sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.kind === b.kind ? a.order - b.order : a.kind === 'movement' ? -1 : 1),
  );
  return renderTimeline(nodes);
}

function renderTimeline(nodes: TimelineNode[]): {
  items: SupplyMovementItem[];
  timestamps: Date[];
} {
  let balanceMilli = 0;
  const items: SupplyMovementItem[] = [];
  const timestamps: Date[] = [];
  for (const node of nodes) {
    if (node.kind === 'movement') {
      const beforeMilli = balanceMilli;
      balanceMilli += node.op.quantityMilli;
      items.push(toMovementItem(node.op, beforeMilli, balanceMilli));
    } else {
      items.push(toCheckItem(node.count, balanceMilli));
    }
    timestamps.push(node.createdAt);
  }
  return { items, timestamps };
}

function toCheckItem(
  count: RawStockCountRecord,
  balanceMilli: number,
): SupplyMovementItem {
  const formattedQty = signedQuantityFromMilli(signedMilliOf(count.quantity));
  return {
    id: -count.id,
    kind: 'CHECK',
    kindLabel: kindToPortuguese('CHECK'),
    quantity: '0',
    balanceAfter: signedQuantityFromMilli(balanceMilli),
    origin: `Conferido: ${formattedQty} (sem diferença)`,
    link: null,
    createdByName: count.createdByName,
    createdAt: count.createdAt.toISOString(),
  };
}

/**
 * Monta o relatório completo de movimentações de um insumo com agrupamento por operação,
 * conferências sem diferença, saldo acumulado, totalizadores do período e lista filtrada.
 *
 * @example buildSupplyMovementsReport(source, { from: '2026-09-01' }, 'America/Sao_Paulo')
 */
export function buildSupplyMovementsReport(
  source: {
    supply: { id: number; name: string; countUnit: string };
    movements: RawStockMovementRecord[];
    counts?: RawStockCountRecord[];
  },
  query: StockMovementsQuery,
  timeZone: string,
): SupplyMovementsReport {
  const grouped = groupMovementsByOperation(source.movements);
  const timeline = buildTimeline(grouped, source.counts ?? []);
  const totals = calculatePeriodTotals(grouped, query, timeZone);
  const entries = timeline.timestamps.map((createdAt) => ({ createdAt }));
  const movements = filterMovements(timeline.items, entries, query, timeZone);
  return {
    supply: source.supply,
    totals,
    movements,
  };
}
