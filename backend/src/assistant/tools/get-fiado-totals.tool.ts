import { formatCents, toCents } from '../../common/money.js';
import type { AssistantTool } from '../contracts/assistant-tool.js';
import type { OpenFiadoReader } from './tool-reads.js';

export type FiadoTotalsInput = Record<string, never>;

export type FiadoTotalsOutput = { customers: number; openTotal: string };

/**
 * Fiado em aberto: só quantos clientes devem e o total. Nome, telefone e endereço nunca saem.
 *
 * @example await tool.handle(call) // { customers: 7, openTotal: '640.00' }
 */
export class GetFiadoTotalsTool implements AssistantTool<
  FiadoTotalsInput,
  FiadoTotalsOutput
> {
  readonly name = 'get_fiado_totals';

  constructor(private readonly fiado: OpenFiadoReader) {}

  async handle(): Promise<FiadoTotalsOutput> {
    const debtors = await this.fiado.listOpen();
    const cents = debtors.reduce(
      (sum, debtor) => sum + toCents(debtor.openTotal),
      0,
    );
    return { customers: debtors.length, openTotal: formatCents(cents) };
  }
}
