import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { CostsModule } from '../costs/costs.module.js';
import { FiadoModule } from '../fiado/fiado.module.js';
import { PurchasesModule } from '../purchases/purchases.module.js';
import { ReportModule } from '../report/report.module.js';
import { StockModule } from '../stock/stock.module.js';
import { AskAssistantService } from './ask-assistant.service.js';
import { ASSISTANT_LOG, jsonAssistantLog } from './assistant-log.js';
import { ASSISTANT_RUNNER_PROVIDER } from './assistant-runner.provider.js';
import { ASSISTANT_CHAT, SUPPLY_FINDER } from './assistant.api.js';
import { AssistantChatService } from './assistant-chat.service.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import {
  ASSISTANT_TOOLKIT_PROVIDER,
  AssistantToolSources,
} from './assistant-tool-sources.js';
import { AssistantController } from './assistant.controller.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { ItemAliasesService } from './item-aliases.service.js';
import { ShortcutsService } from './shortcuts.service.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { SupplyFinderService } from './supply-finder.service.js';
import { ALIAS_REPOSITORY } from './persistence/alias-repository.js';
import { ASSISTANT_REPOSITORY } from './persistence/assistant-repository.js';
import { PrismaAliasRepository } from './persistence/prisma-alias.repository.js';
import { PrismaAssistantRepository } from './persistence/prisma-assistant.repository.js';
import { PrismaShortcutRepository } from './persistence/prisma-shortcut.repository.js';
import { SHORTCUT_REPOSITORY } from './persistence/shortcut-repository.js';
import { PrismaConsumptionSource } from './persistence/prisma-consumption.source.js';
import { PrismaProductLinesSource } from './persistence/prisma-product-lines.source.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
} from './runtime/anthropic/model-registry.js';

/** Assistente do dono (Etapa 1: aba, só leitura). Plano em docs/superpowers/plans/2026-12-10-assistente-etapa-1.md. */
@Module({
  // As ferramentas leem pelos serviços das telas: os números batem com o que o dono já vê.
  imports: [
    AnalyticsModule,
    ReportModule,
    CostsModule,
    StockModule,
    PurchasesModule,
    FiadoModule,
  ],
  controllers: [AssistantController],
  providers: [
    {
      provide: ASSISTANT_MODEL_SETTINGS,
      useFactory: () => readModelSettings(process.env),
    },
    ...BUSINESS_CLOCK_PROVIDERS,
    { provide: ASSISTANT_REPOSITORY, useClass: PrismaAssistantRepository },
    { provide: ALIAS_REPOSITORY, useClass: PrismaAliasRepository },
    { provide: SHORTCUT_REPOSITORY, useClass: PrismaShortcutRepository },
    AssistantConversationsService,
    PrismaConsumptionSource,
    PrismaProductLinesSource,
    PrismaSupplyCatalogSource,
    AssistantToolSources,
    ASSISTANT_TOOLKIT_PROVIDER,
    ASSISTANT_RUNNER_PROVIDER,
    { provide: ASSISTANT_LOG, useValue: jsonAssistantLog },
    AskAssistantService,
    DeterministicAnswerService,
    RefineAnswerService,
    ItemAliasesService,
    ShortcutsService,
    { provide: ASSISTANT_CHAT, useClass: AssistantChatService },
    { provide: SUPPLY_FINDER, useClass: SupplyFinderService },
  ],
  // Outros canais (WhatsApp) só enxergam a porta pública de assistant.api.ts.
  exports: [ASSISTANT_CHAT, SUPPLY_FINDER],
})
export class AssistantModule {}
