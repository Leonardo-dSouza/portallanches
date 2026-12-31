import type { SessionUser } from '../auth/session-user.js';
import type { SupplyFinder } from '../assistant/assistant.api.js';
import { supplyChoice } from '../assistant/domain/supply-choice.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  ControlledSupply,
  ExpenseNight,
  ManualExpense,
  ManualExpenseEntry,
} from '../expenses/expenses.api.js';
import type { StockBalanceReader } from '../stock/stock.api.js';
import type { BotActionLogEntry } from './bot-action-log.js';
import type {
  ActionChoice,
  ActionReply,
  ChatMoment,
} from './bot-actions.api.js';
import { FakeActionDrafts } from './bot-actions-fakes.fixture.js';
import { BotActionsService } from './bot-actions.service.js';
import { DraftLinesService } from './draft-lines.service.js';
import { ExpenseChatService } from './expense-chat.service.js';
import { FillAnswerService } from './fill-answer.service.js';
import { ExpenseViewService } from './expense-view.service.js';
import { SaveExpenseService } from './save-expense.service.js';

export const USER: SessionUser = { id: 1, name: 'ana', role: 'ADMIN' };
export const OTHER_USER: SessionUser = { ...USER, id: 2, name: 'bia' };
/** 18h de 30/12 em São Paulo. */
export const EVENING = new Date('2026-12-30T21:00:00Z');
export const TONIGHT = '2026-12-30';

const supplyOf = (
  id: number,
  name: string,
  packages: ControlledSupply['packages'] = [],
  countUnit = 'un',
): ControlledSupply => ({ id, name, countUnit, packages });

export const SUPPLIES: ControlledSupply[] = [
  supplyOf(10, 'Pão de hambúrguer', [{ name: 'Pacote', quantity: '12' }]),
  supplyOf(11, 'Pão de hot dog', [{ name: 'Pacote', quantity: '10' }]),
  supplyOf(20, 'Refrigerante 2 L', [{ name: 'Caixa', quantity: '6' }]),
  supplyOf(21, 'Coca-Cola 2L', [{ name: 'Fardo', quantity: '6' }]),
  supplyOf(22, 'Coca-Cola 1L'),
  supplyOf(23, 'Coca-Cola 200ml'),
  supplyOf(24, 'Coca-Cola 600ml'),
  supplyOf(25, 'Coca-Cola Zero 600ml'),
  supplyOf(30, 'Bacon', [], 'kg'),
];

/** Gastos em memória com o recorte que o bot usa; `create` só guarda se o último passo não falhar. */
export class FakeManualEntry implements ManualExpenseEntry {
  types = [
    { id: 1, name: 'Mercadoria' },
    { id: 2, name: 'Manutenção' },
    { id: 3, name: 'Gás' },
  ];
  supplies = SUPPLIES;
  current: ExpenseNight = {
    businessDate: TONIGHT,
    closed: false,
    total: '120.00',
  };
  readonly closedNights = new Set<string>();
  readonly created: (ManualExpense & { userId: number })[] = [];
  failure: Error | null = null;
  /** Roda entre a gravação e o último passo, como outra conexão faria. */
  beforeSaved: () => Promise<void> = async () => undefined;

  async activeTypes() {
    return this.types;
  }

  async controlledSupplies() {
    return this.supplies;
  }

  async lastLike({
    supplyId,
    item,
  }: {
    supplyId: number | null;
    item: string;
  }) {
    return (
      this.created.findLast((expense) =>
        supplyId === null
          ? expense.description.split(' · ')[0] === item
          : expense.items.some((line) => line.supplyId === supplyId),
      ) ?? null
    );
  }

  async night(_user: SessionUser, date?: string): Promise<ExpenseNight> {
    const businessDate = date ?? this.current.businessDate;
    const closed =
      this.closedNights.has(businessDate) ||
      (businessDate === this.current.businessDate && this.current.closed);
    return { businessDate, closed, total: this.current.total };
  }

  async create(
    user: SessionUser,
    expense: ManualExpense,
    afterSaved: (tx: Prisma.TransactionClient, id: number) => Promise<void>,
  ) {
    if (this.failure) throw this.failure;
    const id = 153 + this.created.length;
    await this.beforeSaved();
    await afterSaved({} as Prisma.TransactionClient, id);
    this.created.push({ ...expense, userId: user.id });
    return { id, amount: expense.amount };
  }
}

/** A análise de nomes de verdade, sobre os insumos do teste. */
class FakeSupplyFinder implements SupplyFinder {
  constructor(private readonly entry: FakeManualEntry) {}

  async find(text: string, among: readonly { id: number }[]) {
    const items = this.entry.supplies.map(({ id, name }) => ({
      id,
      name,
      category: '',
      active: true,
    }));
    const { chosen, options } = supplyChoice(text, items);
    const ids = among.map(({ id }) => id);
    return { chosen, options: ids.filter((id) => options.includes(id)) };
  }
}

class FakeStockBalance implements StockBalanceReader {
  readonly quantities = new Map([
    [10, '10'],
    [20, '10'],
    [21, '4'],
    [22, '2'],
    [11, '5'],
  ]);

  async list() {
    return [...this.quantities].map(([supplyId, quantity]) => ({
      supplyId,
      quantity,
      countUnit: 'un',
    }));
  }
}

const MOMENT: ChatMoment = {
  openInvoices: 0,
  invoiceAskedUntil: null,
  sparing: false,
};

/** A conversa inteira montada, com atalhos para falar e tocar como a pessoa. */
export class ChatScene {
  now = EVENING;
  moment = { ...MOMENT };
  readonly entry = new FakeManualEntry();
  readonly balance = new FakeStockBalance();
  readonly drafts = new FakeActionDrafts(() => this.now);
  readonly logged: BotActionLogEntry[] = [];
  readonly actions: BotActionsService;
  last: ActionReply | null = null;

  constructor() {
    const clock = () => this.now;
    const { entry, drafts } = this;
    const finder = new FakeSupplyFinder(entry);
    const lines = new DraftLinesService(finder, entry, this.balance);
    const view = new ExpenseViewService(
      entry,
      lines,
      clock,
      'America/Sao_Paulo',
    );
    const saver = new SaveExpenseService(drafts, entry, lines, view);
    const chat = new ExpenseChatService(
      drafts,
      entry,
      lines,
      view,
      saver,
      new FillAnswerService(entry, lines),
    );
    const log = (line: BotActionLogEntry) => void this.logged.push(line);
    this.actions = new BotActionsService(chat, drafts, clock, log);
  }

  /** O texto da resposta; vazio quando a mensagem não é do bot de lançamentos. */
  async say(text: string, user = USER): Promise<string> {
    this.last = await this.actions.text(user, text, this.moment);
    return this.last?.text ?? '';
  }

  /** Chegou uma foto ou um botão da nota. */
  async lookAway(): Promise<string> {
    await this.actions.lookAway(USER);
    return '';
  }

  /** Toca na opção da última resposta pelo começo do título. */
  async tap(title: string, user = USER): Promise<string> {
    return this.press(this.option(title).id, user);
  }

  async press(id: string, user = USER): Promise<string> {
    const reply = await this.actions.button(user, id, this.moment);
    if ('question' in reply) return `pergunta: ${reply.question}`;
    this.last = reply;
    return reply.text;
  }

  option(title: string): ActionChoice {
    const found = this.options().find((o) => o.title.startsWith(title));
    if (found) return found;
    throw new Error(
      `opção "${title}" não está na resposta: recebido [${this.titles().join(', ')}]`,
    );
  }

  titles(): string[] {
    return this.options().map(({ title }) => title);
  }

  waitMinutes(minutes: number): void {
    this.now = new Date(this.now.getTime() + minutes * 60_000);
  }

  private options(): ActionChoice[] {
    const rows = this.last?.list?.sections.flatMap((s) => s.rows) ?? [];
    return [...(this.last?.buttons ?? []), ...rows];
  }
}
