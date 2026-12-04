import type { InvoiceStockCandidate } from '../purchases/invoice-stock-entry.js';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/auth-decorators.js';
import { seesCosts } from '../auth/cost-visibility.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SessionUser } from '../auth/session-user.js';
import type { ExpenseEventRecord } from './expense-events.js';
import type { ExpenseItemRecord, ExpenseRecord } from './expense-repository.js';
import { ExpenseService } from './expense.service.js';

export type ExpenseItemView =
  ExpenseItemRecord | Omit<ExpenseItemRecord, 'amount'>;

export type ExpenseView =
  | ExpenseRecord
  | (Omit<ExpenseRecord, 'priceReview' | 'items'> & {
      items: ExpenseItemView[];
    });

/**
 * Omite o valor de cada item e a tag `priceReview` quando o usuário não vê custos (CAIXA).
 *
 * @example expenseViewFor(caixaUser, record)
 */
export function expenseViewFor(
  user: SessionUser,
  record: ExpenseRecord,
): ExpenseView {
  if (seesCosts(user)) return record;
  const { priceReview: _review, items, ...rest } = record;
  return {
    ...rest,
    items: items.map(({ amount: _amount, ...item }) => item),
  };
}

@Controller()
export class ExpensesController {
  constructor(
    @Inject(ExpenseService) private readonly expenses: ExpenseService,
  ) {}

  @Get('expenses/today')
  async listFor(
    @CurrentUser() user: SessionUser,
    @Query('date') date?: string,
  ): Promise<ExpenseView[]> {
    const rows = await this.expenses.listFor(user, date);
    return rows.map((row) => expenseViewFor(user, row));
  }

  @Post('expenses')
  async create(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
    @Query('date') date?: string,
  ): Promise<ExpenseView> {
    const created = await this.expenses.create(user, body, date);
    return expenseViewFor(user, created);
  }

  @Put('expenses/:id')
  async replace(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
  ): Promise<ExpenseView> {
    const updated = await this.expenses.replace(user, id, body);
    return expenseViewFor(user, updated);
  }

  /** Lançar no estoque a nota de um gasto salvo sem estoque (2026-12-04). */
  @Get('expenses/:id/invoice-stock-candidates')
  async invoiceStockCandidates(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ stockCandidates: InvoiceStockCandidate[] }> {
    const stockCandidates = await this.expenses.invoiceStockCandidates(
      user,
      id,
    );
    return { stockCandidates };
  }

  /** Cancelar no lugar do antigo DELETE (decisão de 2026-11-08). */
  @Post('expenses/:id/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ExpenseView> {
    const canceled = await this.expenses.cancel(user, id);
    return expenseViewFor(user, canceled);
  }

  @Roles('ADMIN')
  @Post('expenses/:id/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ExpenseRecord> {
    return this.expenses.restore(user, id);
  }

  @Roles('ADMIN')
  @Get('expenses/:id/events')
  events(@Param('id', ParseIntPipe) id: number): Promise<ExpenseEventRecord[]> {
    return this.expenses.listEvents(id);
  }

  @Roles('ADMIN')
  @Get('closings/:date/expenses')
  listByDate(@Param('date') date: string): Promise<ExpenseRecord[]> {
    return this.expenses.listByDate(date);
  }
}
