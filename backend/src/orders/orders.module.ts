import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ClosingModule } from '../closing/closing.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { PurchasesModule } from '../purchases/purchases.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StockModule } from '../stock/stock.module.js';
import { CashierLockGuard } from './cashier-lock.guard.js';
import {
  CRYPTO_DELIVERY_CODES,
  DELIVERY_CODE_SOURCE,
} from './delivery-code.js';
import { DiscountReleaseService } from './discount-release.service.js';
import { OrderCancelService } from './order-cancel.service.js';
import { OrderCashSettlementService } from './order-cash-settlement.service.js';
import { OrderDiscountsController } from './order-discounts.controller.js';
import { OrderPaymentService } from './order-payment.service.js';
import { ORDER_REPOSITORY } from './order-repository.js';
import { ORDER_CATALOG, ORDER_EVENT_WRITER } from './orders.api.js';
import { OrderStatusService } from './order-status.service.js';
import { OrderService } from './order.service.js';
import { OrdersController } from './orders.controller.js';
import { PrismaOrderCatalog } from './prisma-order.catalog.js';
import { PrismaOrderEventWriter } from './prisma-order-events.js';
import { PrismaOrderRepository } from './prisma-order.repository.js';

@Module({
  // O último valor pago (preço de custo) vem das compras pela porta LAST_PAID_PRICES (card 23).
  imports: [
    AuthModule,
    ClosingModule,
    PurchasesModule,
    SettingsModule,
    StockModule,
  ],
  controllers: [OrdersController, OrderDiscountsController],
  providers: [
    ...BUSINESS_CLOCK_PROVIDERS,
    OrderService,
    OrderStatusService,
    OrderCancelService,
    OrderPaymentService,
    OrderCashSettlementService,
    CashierLockGuard,
    DiscountReleaseService,
    { provide: ORDER_REPOSITORY, useClass: PrismaOrderRepository },
    { provide: ORDER_CATALOG, useClass: PrismaOrderCatalog },
    { provide: ORDER_EVENT_WRITER, useClass: PrismaOrderEventWriter },
    { provide: DELIVERY_CODE_SOURCE, useValue: CRYPTO_DELIVERY_CODES },
  ],
  // O consumo interno usa o mesmo cardápio do dia (preço, CMV e composição); o fiado
  // (2026-10-25) confere a forma do recebimento e usa a mesma trava do caixa no estorno.
  exports: [ORDER_CATALOG, ORDER_EVENT_WRITER, CashierLockGuard],
})
export class OrdersModule {}
