import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module.js';
import { ClosingModule } from '../closing/closing.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { NfceModule } from '../nfce/nfce.module.js';
import { EXPENSE_INVOICE_REPOSITORY } from './expense-invoice-repository.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import { ExpenseInvoiceService } from './expense-invoice.service.js';
import { ExpenseInvoicesController } from './expense-invoices.controller.js';
import { PrismaExpenseInvoiceRepository } from './prisma-expense-invoice.repository.js';
import { EXPENSE_REPOSITORY } from './expense-repository.js';
import { EXPENSE_TYPE_REPOSITORY } from './expense-type-repository.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseTypesController } from './expense-types.controller.js';
import { PrismaExpenseTypeRepository } from './prisma-expense-type.repository.js';
import { ExpenseService } from './expense.service.js';
import { ExpensesController } from './expenses.controller.js';
import { PrismaExpenseRepository } from './prisma-expense.repository.js';
import { EXPENSE_HABITS } from './expense-habits.source.js';
import {
  INVOICE_EXPENSE_ENTRY,
  MANUAL_EXPENSE_ENTRY,
  OUTSIDE_MARKS_WRITER,
} from './expenses.api.js';
import { InvoiceExpenseEntryService } from './invoice-expense-entry.service.js';
import { ManualExpenseEntryService } from './manual-expense-entry.service.js';
import { PrismaExpenseHabitsSource } from './prisma-expense-habits.source.js';
import { PrismaOutsideMarksWriter } from './prisma-outside-marks.js';

@Module({
  imports: [ClosingModule, NfceModule, StockModule],
  controllers: [
    ExpensesController,
    ExpenseTypesController,
    ExpenseInvoicesController,
  ],
  providers: [
    ExpenseService,
    ExpenseTypeService,
    ExpenseInvoiceReader,
    ExpenseInvoiceService,
    {
      provide: EXPENSE_INVOICE_REPOSITORY,
      useClass: PrismaExpenseInvoiceRepository,
    },
    {
      provide: EXPENSE_TYPE_REPOSITORY,
      useClass: PrismaExpenseTypeRepository,
    },
    { provide: EXPENSE_REPOSITORY, useClass: PrismaExpenseRepository },
    { provide: OUTSIDE_MARKS_WRITER, useClass: PrismaOutsideMarksWriter },
    { provide: INVOICE_EXPENSE_ENTRY, useClass: InvoiceExpenseEntryService },
    { provide: MANUAL_EXPENSE_ENTRY, useClass: ManualExpenseEntryService },
    { provide: EXPENSE_HABITS, useClass: PrismaExpenseHabitsSource },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  // Compras troca as marcas "fora da lanchonete" da nota pelo mesmo adaptador (Bloco 6, 2026-12-14).
  // O bot do WhatsApp lança a nota já lida pela INVOICE_EXPENSE_ENTRY (2026-12-23) e o gasto sem nota pela
  // MANUAL_EXPENSE_ENTRY (2026-12-28).
  exports: [OUTSIDE_MARKS_WRITER, INVOICE_EXPENSE_ENTRY, MANUAL_EXPENSE_ENTRY],
})
export class ExpensesModule {}
