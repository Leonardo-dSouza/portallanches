import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SessionUser } from '../auth/session-user.js';
import type { StockItem } from './stock-status.js';
import { StockService } from './stock.service.js';
import type { SupplyMovementsReport } from './supply-movements.js';

/**
 * Aberto a caixa e admin: os dois veem a situação, as movimentações e fazem ajustes (contagem).
 */
@Controller('stock')
export class StockController {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  @Get()
  list(): Promise<StockItem[]> {
    return this.stock.list();
  }

  /**
   * Movimentações agrupadas de um insumo com saldo acumulado e totalizadores do período.
   *
   * @example GET /stock/supplies/3/movements?from=2026-11-01&to=2026-11-08&kind=ENTRY
   */
  @Get('supplies/:supplyId/movements')
  listMovements(
    @Param('supplyId', ParseIntPipe) supplyId: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('kind') kind?: string,
  ): Promise<SupplyMovementsReport> {
    return this.stock.listMovements(supplyId, { from, to, kind });
  }

  @Post('counts')
  @HttpCode(204)
  saveCounts(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
  ): Promise<void> {
    return this.stock.saveCounts(user, body);
  }
}
