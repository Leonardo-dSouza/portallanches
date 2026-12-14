import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { PrismaPurchaseRepository } from './prisma-purchase.repository.js';
import { PURCHASE_REPOSITORY } from './purchase-repository.js';
import { PurchaseService } from './purchase.service.js';
import { PurchasesController } from './purchases.controller.js';

/** Aba Compras: notas fiscais dos gastos, preços por produto e mercados. */
@Module({
  // Marcas "fora da lanchonete" da nota pela porta dos gastos (OUTSIDE_MARKS_WRITER, Bloco 6).
  imports: [ExpensesModule],
  controllers: [PurchasesController],
  providers: [
    PurchaseService,
    { provide: PURCHASE_REPOSITORY, useClass: PrismaPurchaseRepository },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  // O assistente do dono (src/assistant) lê o quadro de preços pagos.
  exports: [PurchaseService],
})
export class PurchasesModule {}
