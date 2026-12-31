import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { LastPaidPrices } from './last-paid-prices.js';
import { PrismaInvoiceLinking } from './prisma-invoice-linking.js';
import { PrismaPurchaseRepository } from './prisma-purchase.repository.js';
import { PURCHASE_REPOSITORY } from './purchase-repository.js';
import { PurchaseService } from './purchase.service.js';
import { INVOICE_LINKING, LAST_PAID_PRICES } from './purchases.api.js';
import { PurchasesController } from './purchases.controller.js';

/** Aba Compras: notas fiscais dos gastos, preços por produto e mercados. */
@Module({
  // Marcas "fora da lanchonete" da nota pela porta dos gastos (OUTSIDE_MARKS_WRITER, Bloco 6).
  imports: [ExpensesModule],
  controllers: [PurchasesController],
  providers: [
    PurchaseService,
    { provide: PURCHASE_REPOSITORY, useClass: PrismaPurchaseRepository },
    { provide: LAST_PAID_PRICES, useClass: LastPaidPrices },
    { provide: INVOICE_LINKING, useClass: PrismaInvoiceLinking },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  // O assistente do dono (src/assistant) lê o quadro de preços pagos; o desconto do pedido lê o último
  // valor pago (card 23); o bot liga item a insumo na conversa da nota.
  exports: [PurchaseService, LAST_PAID_PRICES, INVOICE_LINKING],
})
export class PurchasesModule {}
