import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import type { MenuReader, SupplyName } from './tool-reads.js';

export type FindSupplyInput = { busca: string };

export type FindSupplyOutput = {
  matches: { supplyId: number; name: string; countUnit: string }[];
  /** Mais de 10 candidatos: peça ao dono para ser mais específico. */
  truncated: boolean;
};

const MAX_MATCHES = 10;

const plain = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();

function matchesAllWords(supply: SupplyName, words: string[]): boolean {
  const name = plain(supply.name);
  return words.every((word) => name.includes(word));
}

/**
 * Insumos pelo nome (sem acento, todas as palavras); "pão" ambíguo devolve a lista para o dono escolher.
 *
 * @example await tool.handle(call) // { matches: [{ supplyId: 10, name: 'Pão de hambúrguer', countUnit: 'un' }] }
 */
export class FindSupplyTool implements AssistantTool<
  FindSupplyInput,
  FindSupplyOutput
> {
  readonly name = 'find_supply';

  constructor(private readonly menu: MenuReader) {}

  async handle(call: ToolCall<FindSupplyInput>): Promise<FindSupplyOutput> {
    const words = plain(call.input().busca).split(/\s+/).filter(Boolean);
    const { snapshot } = await this.menu.sheet();
    const found = snapshot.supplies
      .filter((supply) => matchesAllWords(supply, words))
      .sort(
        (a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name),
      );
    return {
      matches: found.slice(0, MAX_MATCHES).map((supply) => ({
        supplyId: supply.id,
        name: supply.name,
        countUnit: supply.countUnit,
      })),
      truncated: found.length > MAX_MATCHES,
    };
  }
}
