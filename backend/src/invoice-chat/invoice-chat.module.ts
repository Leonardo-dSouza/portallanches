import { Module } from '@nestjs/common';
import { ClosingModule } from '../closing/closing.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { NfceModule } from '../nfce/nfce.module.js';
import { INVOICE_CHAT } from './invoice-chat.api.js';
import { INVOICE_CHAT_LOG, jsonInvoiceChatLog } from './invoice-chat-log.js';
import { InvoiceChatService } from './invoice-chat.service.js';
import { InvoiceIntakeService } from './invoice-intake.service.js';
import { InvoiceViewService } from './invoice-view.service.js';
import { LinkChatService } from './link-chat.service.js';
import { LinkItemsService } from './link-items.service.js';
import { PurchasesModule } from '../purchases/purchases.module.js';
import { SaveInvoiceService } from './save-invoice.service.js';
import { INVOICE_DRAFTS } from './persistence/invoice-draft-repository.js';
import { PrismaInvoiceDraftRepository } from './persistence/prisma-invoice-draft.repository.js';
import { QR_READER } from './qr/qr-reader.js';
import { WorkerQrReader } from './qr/worker-qr-reader.js';

/** Notas pelo chat: da foto do cupom ao gasto gravado, com confirmação. */
@Module({
  imports: [ClosingModule, ExpensesModule, NfceModule, PurchasesModule],
  providers: [
    InvoiceIntakeService,
    InvoiceViewService,
    SaveInvoiceService,
    LinkItemsService,
    LinkChatService,
    { provide: INVOICE_CHAT, useClass: InvoiceChatService },
    { provide: INVOICE_DRAFTS, useClass: PrismaInvoiceDraftRepository },
    { provide: QR_READER, useFactory: () => new WorkerQrReader() },
    { provide: INVOICE_CHAT_LOG, useValue: jsonInvoiceChatLog },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  exports: [INVOICE_CHAT],
})
export class InvoiceChatModule {}
