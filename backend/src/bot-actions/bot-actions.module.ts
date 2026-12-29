import { Module } from '@nestjs/common';
import { AssistantModule } from '../assistant/assistant.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { StockModule } from '../stock/stock.module.js';
import { BOT_ACTION_LOG, jsonBotActionLog } from './bot-action-log.js';
import { BOT_ACTIONS } from './bot-actions.api.js';
import { BotActionsService } from './bot-actions.service.js';
import { DraftLinesService } from './draft-lines.service.js';
import { ExpenseChatService } from './expense-chat.service.js';
import { FillAnswerService } from './fill-answer.service.js';
import { ExpenseViewService } from './expense-view.service.js';
import { ACTION_DRAFTS } from './persistence/action-draft-repository.js';
import { PrismaActionDraftRepository } from './persistence/prisma-action-draft.repository.js';
import { SaveExpenseService } from './save-expense.service.js';

/** Lançamentos pelo chat: do texto ao gasto gravado, com perguntas, correção e confirmação. */
@Module({
  imports: [AssistantModule, ExpensesModule, StockModule],
  providers: [
    { provide: BOT_ACTIONS, useClass: BotActionsService },
    { provide: ACTION_DRAFTS, useClass: PrismaActionDraftRepository },
    { provide: BOT_ACTION_LOG, useValue: jsonBotActionLog },
    ExpenseChatService,
    ExpenseViewService,
    FillAnswerService,
    SaveExpenseService,
    DraftLinesService,
    ...BUSINESS_CLOCK_PROVIDERS,
  ],
  exports: [BOT_ACTIONS],
})
export class BotActionsModule {}
