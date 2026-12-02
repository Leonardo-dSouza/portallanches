import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { planCount } from './fefo.js';
import { parseStockCountInput } from './stock-input.js';
import { STOCK_REPOSITORY, type StockRepository } from './stock-repository.js';
import { buildStockItem, type StockItem } from './stock-status.js';
import {
  buildSupplyMovementsReport,
  parseMovementsQuery,
  type SupplyMovementsReport,
} from './supply-movements.js';

/**
 * Situação e ajustes dos insumos que controlam estoque; entradas vêm pelos gastos e baixas
 * vêm das vendas e consumos internos.
 */
@Injectable()
export class StockService {
  constructor(
    @Inject(STOCK_REPOSITORY) private readonly stock: StockRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
  ) {}

  /** @example (await service.list()).filter((item) => item.flags.belowMin) */
  async list(): Promise<StockItem[]> {
    const today = toBusinessDate(this.clock(), this.timeZone);
    const snapshots = await this.stock.listSnapshots();
    return snapshots.map((snapshot) => buildStockItem(snapshot, today));
  }

  /**
   * Histórico de movimentações de um insumo com saldo acumulado e filtros.
   *
   * @example await service.listMovements(3, { from: '2026-09-01', to: '2026-09-30' })
   */
  async listMovements(
    supplyId: number,
    rawQuery: unknown,
  ): Promise<SupplyMovementsReport> {
    const query = parseMovementsQuery(
      (rawQuery ?? {}) as Record<string, unknown>,
    );
    const source = await this.stock.findSupplyMovements(supplyId);
    if (!source)
      throw new NotFoundException(`Insumo ${supplyId} não encontrado`);
    return buildSupplyMovementsReport(source, query, this.timeZone);
  }

  /** @example await service.saveCounts(user, { items: [{ supplyId: 3, status: 'COUNTED', quantity: 8 }] }) */
  async saveCounts(user: SessionUser, body: unknown): Promise<void> {
    const items = parseStockCountInput(body);
    const ids = items.map((item) => item.supplyId);
    const active = new Set(await this.stock.activeSupplyIds(ids));
    const unknown = ids.filter((id) => !active.has(id));
    if (unknown.length > 0)
      throw new BadRequestException(
        `Insumos inexistentes ou inativos na contagem: ${unknown.join(', ')}; esperado ids de insumos ativos`,
      );
    await this.stock.saveCounts(user.id, items, planCount);
  }
}
