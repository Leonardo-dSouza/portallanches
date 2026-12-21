import { Inject, Injectable, type Provider } from '@nestjs/common';
import { AnalyticsService } from '../analytics/analytics.service.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { CostService } from '../costs/cost.service.js';
import { FiadoQueryService } from '../fiado/fiado-query.service.js';
import { PurchaseService } from '../purchases/purchase.service.js';
import { PeriodReportService } from '../report/period-report.service.js';
import { StockService } from '../stock/stock.service.js';
import { PrismaConsumptionSource } from './persistence/prisma-consumption.source.js';
import { PrismaProductLinesSource } from './persistence/prisma-product-lines.source.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import { AssistantToolkit } from './toolkit/assistant-toolkit.js';
import {
  buildAssistantToolkit,
  type ToolDependencies,
} from './toolkit/tool-catalog.js';

/**
 * Os serviços que as telas já usam, entregues às ferramentas (mesmas regras, mesmos números).
 * "Hoje" é o dia de negócio no fuso da lanchonete, lido a cada chamada.
 *
 * @example buildAssistantToolkit(sources)
 */
@Injectable()
export class AssistantToolSources implements ToolDependencies {
  constructor(
    readonly analytics: AnalyticsService,
    readonly reports: PeriodReportService,
    readonly costs: CostService,
    readonly stock: StockService,
    readonly purchases: PurchaseService,
    readonly fiado: FiadoQueryService,
    readonly consumption: PrismaConsumptionSource,
    readonly products: PrismaProductLinesSource,
    readonly supplies: PrismaSupplyCatalogSource,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
  ) {}

  readonly today = (): string => toBusinessDate(this.clock(), this.timeZone);
}

/** O toolkit das ferramentas de leitura e da de contas, montado sobre os serviços reais. */
export const ASSISTANT_TOOLKIT_PROVIDER: Provider = {
  provide: AssistantToolkit,
  inject: [AssistantToolSources],
  useFactory: (sources: AssistantToolSources) => buildAssistantToolkit(sources),
};
