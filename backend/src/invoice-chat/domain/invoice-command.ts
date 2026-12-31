import { openingsOf, type CommandOpening } from './command-opening.js';

/** O que a pessoa pediu sobre a nota em conversa. */
export type InvoiceCommand =
  | { kind: 'outside' | 'inside'; positions: number[] }
  | { kind: 'discount'; position: number; amount: string }
  | { kind: 'withoutStock' | 'withStock'; positions: number[] | 'all' }
  | { kind: 'listTypes' }
  | { kind: 'listItems' }
  | { kind: 'type'; choice: number }
  /** Sem posição: todos os que faltam. */
  | { kind: 'link'; position: number | null }
  | { kind: 'date'; day: number; month: number }
  | { kind: 'confirm' }
  | { kind: 'cancel' }
  | { kind: 'help' }
  | { kind: 'incomplete'; example: string };

/** Sobra só de números e sinais: a pessoa quis o comando e errou o formato. */
const ONLY_NUMBERS = /^(?:r\$|[\d\s.,;/])*$/;

/**
 * Lê o comando da nota. Nulo quando não é comando: a mensagem é pergunta ao assistente, mesmo que
 * comece com a palavra de um ("desconto total do mês?"). Uma letra errada na palavra passa se o resto
 * está no formato do comando.
 *
 * @example parseInvoiceCommand('fora 4, 5') // { kind: 'outside', positions: [4, 5] }
 */
export function parseInvoiceCommand(text: string): InvoiceCommand | null {
  const openings = openingsOf(text);
  if (!openings[0]?.isExact) return misspelledCommand(openings);
  const [{ entry, rest }] = openings;
  const command = entry.read(rest);
  if (command) return command;
  if (!ONLY_NUMBERS.test(rest)) return null;
  return { kind: 'incomplete', example: entry.example };
}

/**
 * "Descknto 11 1,60" (uso real de 2026-12-30) vale. Exige o que vem depois da palavra: "confrmar" não confirma nada.
 * "cem estoque 2" está a uma letra de dois comandos contrários, e escolher um seria chute.
 */
function misspelledCommand(openings: CommandOpening[]): InvoiceCommand | null {
  const commands = openings
    .filter(({ rest }) => rest !== '')
    .map(({ entry, rest }) => entry.read(rest))
    .filter((command) => command !== null);
  return commands.length === 1 ? commands[0] : null;
}
