import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';
import type { InvoiceCommand } from './invoice-command.js';

// Uma lista só para o leitor de comandos e para a resposta de "ajuda": um não fica diferente do outro.

const POSITIONS = /^\d{1,3}(?:(?:\s*[,;]\s*|\s+e\s+|\s+)\d{1,3})*$/;
const DISCOUNT = new RegExp(`^(\\d{1,3})\\s+(?:r\\$\\s*)?(${TYPED_MONEY})$`);
const DAY_MONTH = /^(\d{1,2})\/(\d{1,2})$/;

interface GlossaryLine {
  example: string;
  meaning: string;
  /** Desfaz outro comando: na ajuda, só o exemplo, junto dos outros. */
  undoes?: true;
}

export interface CommandEntry {
  /** Palavra que abre a mensagem, em minúsculas. */
  word: string;
  /** Linhas dele na ajuda; confirmar e ajuda não têm. */
  lines: readonly GlossaryLine[];
  /** Fala de itens pelo número: aceita "no item" antes dele. */
  aboutItems?: true;
  /** Formato certo, para quem mandou incompleto. */
  example: string;
  /** Lê o que vem depois da palavra; nulo se não servir. */
  read: (rest: string) => InvoiceCommand | null;
}

const positionsIn = (rest: string): number[] | null =>
  POSITIONS.test(rest)
    ? [...new Set((rest.match(/\d+/g) ?? []).map(Number))]
    : null;

const marksItems =
  (kind: 'outside' | 'inside') =>
  (rest: string): InvoiceCommand | null => {
    const positions = positionsIn(rest);
    return positions && { kind, positions };
  };

const marksStock =
  (kind: 'withoutStock' | 'withStock') =>
  (rest: string): InvoiceCommand | null => {
    const positions = rest === '' ? ('all' as const) : positionsIn(rest);
    return positions && { kind, positions };
  };

const wordOnly =
  (kind: 'confirm' | 'cancel' | 'help' | 'listItems') =>
  (rest: string): InvoiceCommand | null =>
    rest === '' ? { kind } : null;

function readDiscount(rest: string): InvoiceCommand | null {
  const match = DISCOUNT.exec(rest);
  if (!match) return null;
  const amount = typedMoney(match[2]);
  return { kind: 'discount', position: Number(match[1]), amount };
}

function readType(rest: string): InvoiceCommand | null {
  if (rest === '') return { kind: 'listTypes' };
  return /^\d{1,3}$/.test(rest) ? { kind: 'type', choice: Number(rest) } : null;
}

function readDate(rest: string): InvoiceCommand | null {
  const match = DAY_MONTH.exec(rest);
  if (!match) return null;
  return { kind: 'date', day: Number(match[1]), month: Number(match[2]) };
}

function readLink(rest: string): InvoiceCommand | null {
  if (rest === '') return { kind: 'link', position: null };
  if (!/^\d{1,3}$/.test(rest)) return null;
  return { kind: 'link', position: Number(rest) };
}

/** Os comandos da nota, na ordem da ajuda. */
export const COMMANDS: readonly CommandEntry[] = [
  {
    word: 'fora',
    aboutItems: true,
    lines: [{ example: 'fora 4', meaning: 'o item 4 não é da lanchonete' }],
    example: 'fora 4',
    read: marksItems('outside'),
  },
  {
    word: 'dentro',
    aboutItems: true,
    lines: [
      {
        example: 'dentro 4',
        meaning: 'o item 4 é da lanchonete',
        undoes: true,
      },
    ],
    example: 'dentro 4',
    read: marksItems('inside'),
  },
  {
    word: 'desconto',
    aboutItems: true,
    lines: [
      {
        example: 'desconto 2 5,00',
        meaning: 'R$ 5,00 de desconto no item 2',
      },
      {
        example: 'desconto 2 0',
        meaning: 'tira o desconto do item 2',
        undoes: true,
      },
    ],
    example: 'desconto 2 5,00',
    read: readDiscount,
  },
  {
    word: 'sem estoque',
    aboutItems: true,
    lines: [
      { example: 'sem estoque 2', meaning: 'o item 2 não entra no estoque' },
    ],
    example: 'sem estoque 2',
    read: marksStock('withoutStock'),
  },
  {
    word: 'com estoque',
    aboutItems: true,
    lines: [
      {
        example: 'com estoque 2',
        meaning: 'o item 2 volta a entrar',
        undoes: true,
      },
    ],
    example: 'com estoque 2',
    read: marksStock('withStock'),
  },
  {
    word: 'ligar',
    aboutItems: true,
    lines: [{ example: 'ligar 4', meaning: 'diz qual insumo é o item 4' }],
    example: 'ligar 4',
    read: readLink,
  },
  {
    word: 'tipo',
    lines: [
      {
        example: 'tipo',
        meaning: 'mostra os tipos; tipo 2 escolhe',
      },
    ],
    example: 'tipo 2',
    read: readType,
  },
  {
    word: 'dia',
    lines: [{ example: 'dia 22/12', meaning: 'muda a noite' }],
    example: 'dia 22/12',
    read: readDate,
  },
  {
    word: 'itens',
    lines: [{ example: 'itens', meaning: 'mostra a lista de novo' }],
    example: 'itens',
    read: wordOnly('listItems'),
  },
  {
    word: 'confirmar',
    lines: [],
    example: 'confirmar',
    read: wordOnly('confirm'),
  },
  {
    word: 'cancelar',
    lines: [{ example: 'cancelar', meaning: 'desiste da nota' }],
    example: 'cancelar',
    read: wordOnly('cancel'),
  },
  { word: 'ajuda', lines: [], example: 'ajuda', read: wordOnly('help') },
];

const LINES = COMMANDS.flatMap(({ lines }) => lines);
const UNDO = LINES.filter(({ undoes }) => undoes);

/** Resposta fixa de "ajuda" com a nota aberta: cabe numa olhada no celular (2026-12-30). */
export const GLOSSARY_TEXT = [
  '*Corrigir a nota*',
  'Use o número do item. Vários descontos: um por linha.',
  '',
  ...LINES.filter(({ undoes }) => !undoes).map(
    ({ example, meaning }) => `*${example}*: ${meaning}`,
  ),
  '',
  `Desfazer: ${UNDO.map(({ example }) => `*${example}*`).join(', ')}`,
  '',
  'Tudo certo? Escreva *confirmar*.',
].join('\n');
