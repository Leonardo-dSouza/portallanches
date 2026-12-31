import type { SessionUser } from '../auth/session-user.js';
import type { ClosingLookup, ClosingRecord } from '../closing/closing.api.js';
import {
  assertCanEditClosing,
  assertCanSelectDate,
} from '../closing/closing-access.js';
import { formatCents, toCents } from '../common/money.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import type { ExpenseSupply } from './expense-repository.js';
import type {
  ExpenseTypeData,
  ExpenseTypeRecord,
  ExpenseTypeRepository,
} from './expense-type-repository.js';

/*
 * Usuários, fechamento, tipos de gasto, insumos e a nota guardada dos testes de gastos. Saíram de
 * `expense-fakes.fixture.ts` (2026-12-02, passou de 700 linhas).
 */

export const CAIXA: SessionUser = { id: 2, name: 'caixa', role: 'CAIXA' };
export const ADMIN: SessionUser = { id: 1, name: 'admin', role: 'ADMIN' };
export const TODAY_CLOSING_ID = 10;

/** Noite do fechamento: o de hoje (id 10) é 22/09; qualquer outro, um dia antigo. */
export function closingDate(closingId: number): string {
  return closingId === TODAY_CLOSING_ID ? '2026-09-22' : '2026-08-01';
}

export class FakeClosingLookup implements ClosingLookup {
  today: ClosingRecord = {
    id: TODAY_CLOSING_ID,
    businessDate: closingDate(TODAY_CLOSING_ID),
    status: 'OPEN',
    motoboyDailyRate: '40.00',
    closedById: null,
    closedAt: null,
    reopenedById: null,
    reopenedAt: null,
    notes: null,
    openingCash: null,
    openedById: null,
    openedAt: null,
    countedById: null,
    countedAt: null,
  };

  askedDates: (string | undefined)[] = [];

  async getFor(_user: SessionUser, rawDate?: string): Promise<ClosingRecord> {
    this.askedDates.push(rawDate);
    return this.today;
  }

  async getOrCreateFor(
    _user: SessionUser,
    rawDate?: string,
  ): Promise<ClosingRecord> {
    this.askedDates.push(rawDate);
    return this.today;
  }

  /** Id diferente do de hoje = fechamento antigo, fora da noite em andamento do caixa. */
  async getById(id: number): Promise<ClosingRecord> {
    if (id === this.today.id) return this.today;
    return { ...this.today, id, businessDate: closingDate(id) };
  }

  assertEditable(user: SessionUser, closing: ClosingRecord): void {
    assertCanEditClosing(user, closing, [this.today.businessDate]);
  }

  assertViewable(user: SessionUser, closing: ClosingRecord): void {
    assertCanSelectDate(user, closing.businessDate, [this.today.businessDate]);
  }

  async getByDate(): Promise<ClosingRecord> {
    return this.today;
  }
}

export class FakeExpenseTypeRepository implements ExpenseTypeRepository {
  readonly records: ExpenseTypeRecord[] = [
    { id: 1, name: 'Gás', nameKey: 'gas', active: true },
    { id: 2, name: 'Velho', nameKey: 'velho', active: false },
    { id: 3, name: 'Mercado', nameKey: 'mercado', active: true },
  ];

  async list(): Promise<ExpenseTypeRecord[]> {
    return this.records;
  }

  async findById(id: number): Promise<ExpenseTypeRecord | null> {
    return this.records.find((r) => r.id === id) ?? null;
  }

  async create(data: ExpenseTypeData): Promise<ExpenseTypeRecord> {
    throw new Error(`não usado neste teste: ${data.name}`);
  }

  async update(id: number): Promise<ExpenseTypeRecord> {
    throw new Error(`não usado neste teste: ${id}`);
  }
}

/** Insumos do repositório falso: dois pães com baixa, batata e tomate sem. */
export const FAKE_EXPENSE_SUPPLIES: readonly ExpenseSupply[] = ([] = [
  {
    id: 10,
    name: 'Pão de Hambúrguer',
    countUnit: 'un',
    active: true,
    deductOnSale: true,
    unitCost: '1.45',
    packages: [{ name: 'pacote', quantity: '12' }],
  },
  {
    id: 11,
    name: 'Pão de Hot Dog',
    countUnit: 'un',
    active: true,
    deductOnSale: true,
    unitCost: '1.44',
    packages: [],
  },
  {
    id: 12,
    name: 'Batata Palito',
    countUnit: 'kg',
    active: true,
    deductOnSale: false,
    unitCost: '11.00',
    packages: [{ name: 'caixa', quantity: '1' }],
  },
  {
    id: 20,
    name: 'Tomate',
    countUnit: 'kg',
    active: true,
    deductOnSale: false,
    unitCost: null,
    packages: [],
  },
]);

/** Nota guardada no repositório falso, com o estado dividido como no banco. */
export interface StoredInvoice {
  id: number;
  expenseId: number;
  invoice: PurchaseDocument;
  /** Posições dos itens fora da lanchonete (2026-10-25). */
  outside: Set<number>;
  businessDiscount: string;
  /** Desconto digitado de cada item (2026-12-19), por posição; ausente = 0,00. */
  discounts: Map<number, string>;
  stockEnteredAt: Date | null;
  itemIds: Map<number, number>;
}

/** Descontos dos itens por posição, como o fake guarda. */
export function discountMap(
  discounts: readonly { position: number; discount: string }[],
): Map<number, string> {
  return new Map(discounts.map((d) => [d.position, d.discount]));
}

/** Soma das linhas de fora da nota guardada, como o Prisma (centavos, sem float). */
export function outsideTotalOf(stored: StoredInvoice): string {
  const cents = stored.invoice.items
    .filter((item) => stored.outside.has(item.position))
    .reduce((sum, item) => sum + toCents(item.total), 0);
  if (cents === 0) return '0.00';
  const discountCents = toCents(stored.invoice.discount);
  const businessDiscountCents = toCents(stored.businessDiscount);
  const netCents = cents - (discountCents - businessDiscountCents);
  return formatCents(netCents);
}
