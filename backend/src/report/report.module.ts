import { Module } from '@nestjs/common';
import { ClosingModule } from '../closing/closing.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { SettingsModule } from '../settings/settings.module.js';
import { PeriodReportController } from './period-report.controller.js';
import { PERIOD_REPORT_SOURCE } from './period-report-source.js';
import { PeriodReportService } from './period-report.service.js';
import { PrismaPeriodReportSource } from './prisma-period-report.source.js';
import { PrismaReportSource } from './prisma-report.source.js';
import { REPORT_SOURCE } from './report-source.js';
import { PAYMENT_METHODS_READER, PERIOD_SALES_READER } from './report.api.js';
import { ReportController } from './report.controller.js';
import { ReportService } from './report.service.js';

@Module({
  imports: [ClosingModule, SettingsModule],
  controllers: [ReportController, PeriodReportController],
  providers: [
    ReportService,
    PeriodReportService,
    { provide: PERIOD_REPORT_SOURCE, useClass: PrismaPeriodReportSource },
    { provide: REPORT_SOURCE, useClass: PrismaReportSource },
    { provide: PERIOD_SALES_READER, useExisting: PERIOD_REPORT_SOURCE },
    { provide: PAYMENT_METHODS_READER, useExisting: REPORT_SOURCE },
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  // A análise (src/analytics) lê as mesmas formas de pagamento e totais por fechamento; o assistente do
  // dono (src/assistant) lê iFood, gastos e motoboy do relatório por período.
  exports: [PERIOD_SALES_READER, PAYMENT_METHODS_READER, PeriodReportService],
})
export class ReportModule {}
