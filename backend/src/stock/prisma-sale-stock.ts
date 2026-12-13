import { Injectable } from '@nestjs/common';
import { fromMilli, toMilli } from '../common/quantity.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  OrderStockWriter,
  SaleOwner,
  SalePolicy,
  SaleShortfall,
} from '../orders/order-stock.js';
import type { SaleNeed } from '../orders/stock-needs.js';
import { planSale, type LotTake, type SalePlan } from './fefo.js';
import { toBalance } from './prisma-lot-balance.js';
import { ownerColumns, type SaleOwnerColumns } from './sale-owner.js';
import { netTakenByLot } from './sale-reversal.js';
import { stockOutError, type StockOutItem } from './stock-out.js';

type Tx = Prisma.TransactionClient;

/** Quantidade com sinal do movimento ('-3' na venda) em milésimos. */
const signedMilli = (quantity: Prisma.Decimal): number =>
  quantity.isNegative()
    ? -toMilli(quantity.abs().toString())
    : toMilli(quantity.toString());

/** Quanto o dono já tinha por insumo (baixado + vendido além do saldo), em milésimos. */
export type HeldBySupply = Map<number, number>;

function addHeld(held: HeldBySupply, supplyId: number, milli: number) {
  held.set(supplyId, (held.get(supplyId) ?? 0) + milli);
}

/** Tira a venda além do saldo pendente do dono e devolve quanto era, por insumo. */
async function dropOversales(tx: Tx, owner: SaleOwner): Promise<HeldBySupply> {
  const rows = await tx.stockOversale.findMany({
    where: owner,
    select: { supplyId: true, quantity: true },
  });
  await tx.stockOversale.deleteMany({ where: owner });
  const held: HeldBySupply = new Map();
  for (const row of rows)
    addHeld(held, row.supplyId, toMilli(row.quantity.toString()));
  return held;
}

/**
 * Devolve a cada lote o que as vendas do dono tiraram e ainda não voltou; a venda além do
 * saldo que ainda estava pendente some junto (o pedido mudou ou saiu). Devolve quanto o dono
 * tinha por insumo, para a edição só barrar o que cresceu.
 */
async function returnSale(
  tx: Tx,
  owner: SaleOwner,
  userId: number,
): Promise<HeldBySupply> {
  const held = await dropOversales(tx, owner);
  const moves = await tx.stockMovement.findMany({
    where: { ...owner, kind: { in: ['SALE', 'SALE_RETURN'] } },
    select: { lotId: true, supplyId: true, quantity: true },
  });
  const signed = moves.map((m) => ({ ...m, milli: signedMilli(m.quantity) }));
  for (const back of netTakenByLot(signed)) {
    addHeld(held, back.supplyId, back.milli);
    await returnToLot(tx, { owner, userId }, back);
  }
  return held;
}

/** Devolve ao lote o que a venda tirou, com o SALE_RETURN do dono no histórico. */
async function returnToLot(
  tx: Tx,
  by: { owner: SaleOwner; userId: number },
  back: { lotId: number; supplyId: number; milli: number },
): Promise<void> {
  const quantity = fromMilli(back.milli);
  await tx.stockLot.update({
    where: { id: back.lotId },
    data: { remaining: { increment: quantity } },
  });
  await tx.stockMovement.create({
    data: {
      supplyId: back.supplyId,
      lotId: back.lotId,
      ...ownerColumns(by.owner),
      kind: 'SALE_RETURN',
      quantity,
      createdById: by.userId,
    },
  });
}

/** Lotes com saldo do insumo, travados até o fim da transação. */
async function lockedLots(tx: Tx, supplyId: number) {
  // Dois caixas vendendo a mesma lata ao mesmo tempo não tiram do mesmo saldo.
  await tx.$queryRaw`SELECT id FROM stock_lots WHERE supply_id = ${supplyId} AND remaining > 0 FOR UPDATE`;
  return tx.stockLot.findMany({
    where: { supplyId, remaining: { gt: 0 } },
    select: { id: true, remaining: true, expiresOn: true },
  });
}

/** A baixa de um insumo e de quem ela é (as duas colunas nulas se o dono já foi apagado). */
export interface LotSale extends SaleOwnerColumns {
  userId: number;
  supplyId: number;
}

/**
 * Baixa de um pedido ou consumo num lote (movimento SALE com o dono). Também usada pela entrada
 * que desconta uma venda além do saldo.
 *
 * @example await takeSaleFromLot(tx, { orderId: 7, staffConsumptionId: null, userId: 2, supplyId: 30 }, { lotId: 14, milli: 2000 });
 */
export async function takeSaleFromLot(
  tx: Tx,
  sale: LotSale,
  take: LotTake,
): Promise<void> {
  const quantity = fromMilli(take.milli);
  await tx.stockLot.update({
    where: { id: take.lotId },
    data: { remaining: { decrement: quantity } },
  });
  await tx.stockMovement.create({
    data: {
      supplyId: sale.supplyId,
      lotId: take.lotId,
      orderId: sale.orderId,
      staffConsumptionId: sale.staffConsumptionId,
      kind: 'SALE',
      quantity: `-${quantity}`,
      createdById: sale.userId,
    },
  });
}

/** Guarda o que o saldo não cobriu ("Conferir" na Situação) e devolve o aviso com o nome. */
async function recordOversale(
  tx: Tx,
  owner: SaleOwner,
  supplyId: number,
  missingMilli: number,
): Promise<SaleShortfall> {
  const quantity = fromMilli(missingMilli);
  await tx.stockOversale.create({
    data: { supplyId, ...ownerColumns(owner), quantity },
  });
  const supply = await tx.supply.findUniqueOrThrow({
    where: { id: supplyId },
    select: { name: true },
  });
  return { supplyId, supplyName: supply.name, missing: quantity };
}

interface PlannedSale {
  need: SaleNeed;
  plan: SalePlan;
}

async function planNeeds(tx: Tx, needs: SaleNeed[]): Promise<PlannedSale[]> {
  const planned: PlannedSale[] = [];
  for (const need of needs) {
    const lots = await lockedLots(tx, need.supplyId);
    planned.push({ need, plan: planSale(lots.map(toBalance), need.milli) });
  }
  return planned;
}

/**
 * Falta saldo e o dono pede mais do que já tinha. Na edição que não aumenta o insumo (trocar o
 * pagamento), a falta antiga não barra: volta a ser venda além do saldo, como antes (revisão
 * de 2026-12-02: uma contagem ou um pedido antigo com "Conferir" davam 409 ao trocar o pagamento).
 */
function grewPastStock(planned: PlannedSale, held: HeldBySupply): boolean {
  if (planned.plan.missingMilli <= 0) return false;
  return planned.need.milli > (held.get(planned.need.supplyId) ?? 0);
}

async function buildStockOutItems(
  tx: Tx,
  missing: PlannedSale[],
): Promise<StockOutItem[]> {
  const ids = missing.map((p) => p.need.supplyId);
  const rows = await tx.supply.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return missing.map(({ need, plan }) => ({
    supplyId: need.supplyId,
    supplyName: names.get(need.supplyId) ?? `#${need.supplyId}`,
    available: fromMilli(need.milli - plan.missingMilli),
    needed: fromMilli(need.milli),
  }));
}

async function applyPlannedSales(
  tx: Tx,
  owner: SaleOwner,
  userId: number,
  planned: PlannedSale[],
): Promise<SaleShortfall[]> {
  const shortfalls: SaleShortfall[] = [];
  for (const { need, plan } of planned) {
    const sale = { ...ownerColumns(owner), userId, supplyId: need.supplyId };
    for (const take of plan.takes) await takeSaleFromLot(tx, sale, take);
    if (plan.missingMilli > 0) {
      shortfalls.push(
        await recordOversale(tx, owner, need.supplyId, plan.missingMilli),
      );
    }
  }
  return shortfalls;
}

/** Baixa das bebidas a cada pedido do dia (pedido do usuário, 2026-10-09) e consumo interno. */
@Injectable()
export class PrismaSaleStock implements OrderStockWriter {
  async syncSale(
    tx: Tx,
    owner: SaleOwner,
    userId: number,
    needs: SaleNeed[],
    policy: SalePolicy,
  ): Promise<SaleShortfall[]> {
    const held = await returnSale(tx, owner, userId);
    const planned = await planNeeds(tx, needs);
    const blocked = planned.filter((p) => grewPastStock(p, held));
    if (policy === 'block' && blocked.length > 0) {
      throw stockOutError(await buildStockOutItems(tx, blocked));
    }
    return applyPlannedSales(tx, owner, userId, planned);
  }
}
