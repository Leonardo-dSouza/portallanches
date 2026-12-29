import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  SUPPLY_FINDER,
  type SupplyFinder,
} from '../assistant/assistant.api.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import {
  MANUAL_EXPENSE_ENTRY,
  type ControlledSupply,
  type ManualExpenseEntry,
} from '../expenses/expenses.api.js';
import { STOCK_BALANCE, type StockBalanceReader } from '../stock/stock.api.js';
import type { DraftLine, ExpenseDetails } from './domain/expense-draft.js';
import { ONLY_EXPENSE } from './domain/expense-questions.js';
import type { StockEntry } from './domain/expense-summary.js';
import {
  enteredQuantity,
  matchQuantity,
  readQuantity,
} from './domain/line-quantity.js';

/** O item com a escolha feita, e o que avisar se a quantidade escrita não serviu. */
type Settled = { line: DraftLine; problem: string | null };

const asExpenseOnly = (line: DraftLine): DraftLine => ({
  ...line,
  supply: null,
  settled: true,
});

/** O insumo escolhido, com a quantidade que a pessoa já tinha escrito, se ela servir para ele. */
function asSupply(line: DraftLine, supply: ControlledSupply): Settled {
  const chosen = {
    ...line,
    supply: { id: supply.id, name: supply.name },
    settled: true,
  };
  const uncounted = { ...chosen, quantity: null, packageName: null };
  if (line.quantity === null) return { line: uncounted, problem: null };
  const counted = matchQuantity(line, supply);
  return 'problem' in counted
    ? { line: uncounted, problem: counted.problem }
    : { line: { ...chosen, ...counted }, problem: null };
}

const replaced = (
  details: ExpenseDetails,
  index: number,
  line: DraftLine,
): ExpenseDetails => ({ ...details, lines: details.lines.with(index, line) });

/** Liga cada item escrito ao insumo do estoque, ou o deixa só como gasto. */
@Injectable()
export class DraftLinesService {
  constructor(
    @Inject(SUPPLY_FINDER) private readonly finder: SupplyFinder,
    @Inject(MANUAL_EXPENSE_ENTRY) private readonly entry: ManualExpenseEntry,
    @Inject(STOCK_BALANCE) private readonly balance: StockBalanceReader,
  ) {}

  /**
   * Resolve os itens que não deixam dúvida; os genéricos continuam à espera da escolha.
   *
   * @example (await lines.settle(details)).details.lines[0].supply // { id: 7, name: 'Coca-Cola 2L' }
   */
  async settle(
    details: ExpenseDetails,
  ): Promise<{ details: ExpenseDetails; problems: string[] }> {
    if (details.lines.every(({ settled }) => settled))
      return { details, problems: [] };
    const supplies = await this.entry.controlledSupplies();
    const settled = await Promise.all(
      details.lines.map((line) => this.settleLine(line, supplies)),
    );
    return {
      details: { ...details, lines: settled.map(({ line }) => line) },
      problems: settled.flatMap(({ problem }) => problem ?? []),
    };
  }

  /** Os insumos que combinam com o item, do mais comprado para o menos. */
  async optionsFor({ name }: DraftLine): Promise<ControlledSupply[]> {
    if (name === '') return [];
    const supplies = await this.entry.controlledSupplies();
    const { options } = await this.finder.find(name, supplies);
    return supplies.filter(({ id }) => options.includes(id));
  }

  /**
   * Junta mais uma palavra ao item em dúvida ("2L", "de hot dog"); nulo se ela não separa os que combinavam. Um só
   * restante é a escolha, porque a pessoa respondeu olhando a lista.
   *
   * @example await lines.narrow(change, 0, '2L') // a linha com a Coca-Cola 2L
   */
  async narrow(
    { details, problems }: { details: ExpenseDetails; problems: string[] },
    index: number,
    text: string,
  ): Promise<{ details: ExpenseDetails; problems: string[] } | null> {
    const line = details.lines[index];
    const before = (await this.optionsFor(line)).map(({ id }) => id);
    for (const name of [`${line.name} ${text}`, text]) {
      const found = await this.optionsFor({ ...line, name });
      const left = found.filter(({ id }) => before.includes(id));
      if (left.length === 0 || left.length === before.length) continue;
      const named = { ...line, name, typed: `${line.typed} ${text}` };
      const next = replaced(details, index, named);
      if (left.length > 1) return { details: next, problems };
      const chosen = await this.choose(next, index, String(left[0].id));
      return { ...chosen, problems: [...problems, ...chosen.problems] };
    }
    return null;
  }

  /** A escolha na lista: um insumo ou "Outro, só o gasto". */
  async choose(
    details: ExpenseDetails,
    index: number,
    value: string,
  ): Promise<{ details: ExpenseDetails; problems: string[] }> {
    const line = details.lines[index];
    if (value === ONLY_EXPENSE)
      return {
        details: replaced(details, index, asExpenseOnly(line)),
        problems: [],
      };
    const supply = await this.supplyOf(Number(value));
    const { line: chosen, problem } = asSupply(line, supply);
    return {
      details: replaced(details, index, chosen),
      problems: problem ? [problem] : [],
    };
  }

  /** A quantidade escrita; lança 400 com o que o insumo aceita se ela não servir. */
  async withQuantity(
    details: ExpenseDetails,
    index: number,
    text: string,
  ): Promise<ExpenseDetails> {
    const line = details.lines[index];
    // Ainda sem o insumo: guarda como foi escrita e confere quando ele for escolhido.
    const early = !line.settled && readQuantity(text);
    if (early) return replaced(details, index, { ...line, ...early });
    if (!line.supply)
      throw new BadRequestException('Esse item não mexe no estoque.');
    const typed = readQuantity(text);
    if (!typed)
      throw new BadRequestException(`Não entendi "${text.slice(0, 40)}".`);
    const supply = await this.supplyOf(line.supply.id);
    const counted = matchQuantity(typed, supply);
    if ('problem' in counted) throw new BadRequestException(counted.problem);
    return replaced(details, index, { ...line, ...counted });
  }

  /** O antes e o que entra, por linha; nulo na que é só gasto. É informativo: a compra soma, não substitui. */
  async stockOf({ lines }: ExpenseDetails): Promise<(StockEntry | null)[]> {
    if (lines.every(({ supply }) => supply === null))
      return lines.map(() => null);
    const [supplies, balances] = await Promise.all([
      this.entry.controlledSupplies(),
      this.balance.list(),
    ]);
    const now = new Map(balances.map((b) => [b.supplyId, b.quantity]));
    return lines.map((line) => {
      const supply = supplies.find(({ id }) => id === line.supply?.id);
      const entering = supply && enteredQuantity(line, supply);
      if (!entering) return null;
      const { id, countUnit } = supply;
      const before = now.get(id) ?? '0';
      // O mesmo insumo em duas linhas: a segunda parte do saldo que a primeira deixa.
      now.set(id, fromMilli(toMilli(before) + toMilli(entering)));
      return { before, entering, countUnit };
    });
  }

  async supplyOf(id: number): Promise<ControlledSupply> {
    const supplies = await this.entry.controlledSupplies();
    const supply = supplies.find((candidate) => candidate.id === id);
    if (supply) return supply;
    throw new BadRequestException(
      'Esse item não tem mais controle de estoque. Escolha outro.',
    );
  }

  private async settleLine(
    line: DraftLine,
    supplies: ControlledSupply[],
  ): Promise<Settled> {
    if (line.settled || line.name === '') return { line, problem: null };
    const { chosen, options } = await this.finder.find(line.name, supplies);
    const supply = supplies.find(({ id }) => id === chosen);
    if (supply) return asSupply(line, supply);
    const isGeneric = options.length > 0;
    return { line: isGeneric ? line : asExpenseOnly(line), problem: null };
  }
}
