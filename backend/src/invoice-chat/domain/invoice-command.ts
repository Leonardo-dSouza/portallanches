import { COMMANDS } from './command-glossary.js';

/** O que a pessoa pediu sobre a nota em conversa. */
export type InvoiceCommand =
  | { kind: 'outside' | 'inside'; positions: number[] }
  | { kind: 'discount'; position: number; amount: string }
  | { kind: 'withoutStock' | 'withStock'; positions: number[] | 'all' }
  | { kind: 'listTypes' }
  | { kind: 'type'; choice: number }
  | { kind: 'date'; day: number; month: number }
  | { kind: 'confirm' }
  | { kind: 'cancel' }
  | { kind: 'help' }
  | { kind: 'incomplete'; example: string };

/** Sobra só de números e sinais: a pessoa quis o comando e errou o formato. */
const ONLY_NUMBERS = /^(?:r\$|[\d\s.,;/])*$/;

/**
 * Lê o comando da nota. Nulo quando não é comando: a mensagem é pergunta ao assistente, mesmo que
 * comece com a palavra de um ("desconto total do mês?").
 *
 * @example parseInvoiceCommand('fora 4, 5') // { kind: 'outside', positions: [4, 5] }
 */
export function parseInvoiceCommand(text: string): InvoiceCommand | null {
  const typed = text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s.!]+$/, '')
    .trim();
  const entry = COMMANDS.find(
    ({ word }) => typed === word || typed.startsWith(`${word} `),
  );
  if (!entry) return null;
  const rest = typed.slice(entry.word.length).trim();
  const command = entry.read(rest);
  if (command) return command;
  if (!ONLY_NUMBERS.test(rest)) return null;
  return { kind: 'incomplete', example: entry.example };
}
