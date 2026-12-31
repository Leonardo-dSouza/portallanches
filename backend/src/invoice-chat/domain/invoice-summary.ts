import {
  brl,
  dayMonth,
  formatQuantity,
} from '../../assistant/domain/card-format.js';
import { toBusinessDate } from '../../closing/business-date.js';
import { formatCents, toCents } from '../../common/money.js';
import type { InvoiceEntrySummary } from '../../expenses/expenses.api.js';
import type { PurchaseDocument, NfceItem } from '../../nfce/nfce-invoice.js';
import { plainMoney } from './change-lines.js';
import {
  stockPositionsOf,
  type DraftChoices,
  type NoteInChat,
} from './draft-choices.js';

// A nota em duas mensagens (pedido do usuário, 2026-12-30: "muito texto, e tudo junto, e fica mandando de novo"):
// a lista vai uma vez; as informações vão com os botões e se repetem a cada correção.

/** Nome do tipo escolhido (nulo: falta escolher) e a noite de hoje, para dizer "hoje". */
export interface SummaryContext {
  typeName: string | null;
  today: string;
}

/** O nome vem do mercado: um "*" nele abriria negrito no meio da lista. */
export const unstyled = (name: string): string =>
  name
    .replace(/[*_~`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Vazio some; os outros ficam separados por uma linha em branco. */
const joinBlocks = (blocks: readonly string[][]): string =>
  blocks
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join('\n'))
    .join('\n\n');

/**
 * A primeira mensagem: os itens separados pelo destino, com o número que os comandos usam. O que entra no estoque
 * leva o nome do insumo e, embaixo, a descrição do cupom: é onde a pessoa vê uma ligação errada antes de confirmar.
 *
 * @example noteText(draft, summary) // '*Assaí · 30/12 · 19 itens*\n\n*Entra no estoque*\n1) 1 kg · Bacon · 32,90\n_BACON FAT_…'
 */
export function noteText(
  { invoice, choices }: NoteInChat,
  summary: InvoiceEntrySummary,
): string {
  const { outsidePositions } = choices;
  const entering = stockPositionsOf(choices, summary.stockCandidates);
  const groupOf = ({ position }: NfceItem): string => {
    if (outsidePositions.includes(position)) return 'Fora da lanchonete';
    if (entering.includes(position)) return STOCK_GROUP;
    return summary.unlinkedPositions.includes(position)
      ? 'Sem ligação'
      : 'Só no gasto';
  };
  const groups = GROUPS.map((group) => {
    const items = invoice.items.filter((item) => groupOf(item) === group);
    const lines = items.flatMap((item) =>
      group === STOCK_GROUP
        ? stockLines(item, choices, summary)
        : [itemLine(item, item.description, choices)],
    );
    return lines.length > 0 ? [`*${group}*`, ...lines] : [];
  });
  return joinBlocks([[titleLine(invoice, summary)], ...groups]);
}

const STOCK_GROUP = 'Entra no estoque';
const GROUPS = [
  STOCK_GROUP,
  'Só no gasto',
  'Sem ligação',
  'Fora da lanchonete',
];

/**
 * A segunda mensagem, que leva os botões: o que mudou, o total, as escolhas e os avisos. Cabe no limite de 1.024 da
 * Meta para mensagem com botões.
 *
 * @example infoText(draft, summary, context, ['Item 11: desconto de 1,60'])
 */
export function infoText(
  { invoice, choices }: NoteInChat,
  { businessAmount, unlinkedPositions }: InvoiceEntrySummary,
  { typeName, today }: SummaryContext,
  changes: string[] = [],
): string {
  return joinBlocks([
    changes,
    [`*Total: ${brl(businessAmount)}*`],
    [
      `Tipo: ${typeName ?? 'falta escolher, escreva *tipo*'}`,
      `Noite: ${nightLabel(choices.businessDate, today)}`,
    ],
    [
      ...looseDiscountLine(invoice.discount, choices),
      ...unlinkedLine({ invoice, choices }, unlinkedPositions),
    ],
    ['Para corrigir, escreva *ajuda*'],
  ]);
}

const itemCount = (count: number): string =>
  count === 1 ? '1 item' : `${count} itens`;

function titleLine(
  { items, issuedAt }: PurchaseDocument,
  { vendorName }: InvoiceEntrySummary,
): string {
  const issued = dayMonth(toBusinessDate(issuedAt));
  const parts = [unstyled(vendorName), issued, itemCount(items.length)];
  return `*${parts.join(' · ')}*`;
}

/**
 * O Android transforma "510 12" e "1. 6" em telefone: a quantidade fica longe do número que termina a descrição, e o
 * número do item leva parêntese.
 */
function itemLine(
  item: NfceItem,
  name: string,
  { itemDiscounts }: DraftChoices,
): string {
  const { position, quantity, unit, total } = item;
  const own = itemDiscounts.find((d) => d.position === position);
  const discount = own ? ` (desconto ${plainMoney(own.discount)})` : '';
  const amount = `${formatQuantity(quantity)} ${unit.toLowerCase()}`;
  return `${position}) ${amount} · ${unstyled(name)} · ${plainMoney(total)}${discount}`;
}

/** A linha em itálico completa a de cima: o corte em várias mensagens não separa as duas (reply-text.ts do WhatsApp). */
function stockLines(
  item: NfceItem,
  choices: DraftChoices,
  { stockCandidates }: InvoiceEntrySummary,
): string[] {
  const linked = stockCandidates.find((c) => c.position === item.position);
  const description = unstyled(item.description);
  return [
    itemLine(item, linked?.supplyName ?? item.description, choices),
    ...(description ? [`_${description}_`] : []),
  ];
}

const nightLabel = (businessDate: string, today: string): string =>
  businessDate === today
    ? `hoje (${dayMonth(businessDate)})`
    : dayMonth(businessDate);

/** O que a pessoa mandou não ligar já está decidido: não é aviso. */
function unlinkedLine(
  { invoice, choices }: NoteInChat,
  unlinkedPositions: readonly number[],
): string[] {
  const { length } = invoice.items.filter(
    ({ position, code }) =>
      unlinkedPositions.includes(position) &&
      !choices.skippedCodes.includes(code),
  );
  return length > 0 ? [`⚠ ${itemCount(length)} sem ligação`] : [];
}

/** Desconto da nota que ninguém disse de qual item é. */
function looseDiscountLine(
  noteDiscount: string,
  { itemDiscounts }: DraftChoices,
): string[] {
  const placed = itemDiscounts.reduce((sum, d) => sum + toCents(d.discount), 0);
  const loose = toCents(noteDiscount) - placed;
  return loose > 0 ? [`⚠ Desconto de ${brl(formatCents(loose))} sem item`] : [];
}
