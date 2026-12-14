import { Module } from '@nestjs/common';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { ORDER_STOCK } from '../orders/orders.api.js';
import { PrismaSaleStock } from './prisma-sale-stock.js';
import { PrismaStockRepository } from './prisma-stock.repository.js';
import { StockController } from './stock.controller.js';
import { STOCK_REPOSITORY } from './stock-repository.js';
import { StockService } from './stock.service.js';
import { PrismaEntryLotWriter } from './prisma-entry-lot.writer.js';
import { ENTRY_LOT_WRITER } from './stock.api.js';

@Module({
  controllers: [StockController],
  providers: [
    StockService,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
    { provide: ORDER_STOCK, useClass: PrismaSaleStock },
    { provide: ENTRY_LOT_WRITER, useClass: PrismaEntryLotWriter },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  // A baixa dos pedidos (OrdersModule) e a entrada dos gastos (ExpensesModule) gravam pelo estoque, na
  // transação de quem chama; o assistente do dono
  // (src/assistant) lê o saldo.
  exports: [ORDER_STOCK, ENTRY_LOT_WRITER, StockService],
})
export class StockModule {}
