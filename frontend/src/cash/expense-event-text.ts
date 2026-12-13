import { formatMoney } from '../api/money';
import type { ExpenseEvent, ExpenseSnapshot } from '../api/expense-event-types';
import type { ExpenseType } from '../api/types';

const ROLE_LABEL = { CAIXA: 'caixa', ADMIN: 'admin' } as const;

function typeNameOf(id: number, types: ExpenseType[]): string {
  return types.find((t) => t.id === id)?.name ?? `Tipo ${id}`;
}

function invoiceSummary(snapshot: ExpenseSnapshot): string | null {
  if (!snapshot.invoice) return null;
  const outside =
    snapshot.invoice.outsideCount > 0
      ? ` (${snapshot.invoice.outsideCount} fora)`
      : '';
  return `${snapshot.invoice.vendorName}${outside}`;
}

type ChangePair = [string, string];
type InvoiceSnapshot = NonNullable<ExpenseSnapshot['invoice']>;
type PairRule = (
  before: ExpenseSnapshot,
  after: ExpenseSnapshot,
  types: ExpenseType[],
) => ChangePair[];

const amountPairs: PairRule = (before, after) =>
  before.amount === after.amount
    ? []
    : [[formatMoney(before.amount), formatMoney(after.amount)]];

const typePairs: PairRule = (before, after, types) =>
  before.expenseTypeId === after.expenseTypeId
    ? []
    : [
        [
          typeNameOf(before.expenseTypeId, types),
          typeNameOf(after.expenseTypeId, types),
        ],
      ];

const descriptionPairs: PairRule = (before, after) =>
  (before.description ?? '') === (after.description ?? '')
    ? []
    : [
        [
          before.description || 'sem descrição',
          after.description || 'sem descrição',
        ],
      ];

const paymentPairs: PairRule = (before, after) => {
  if (before.paymentLabel === after.paymentLabel) return [];
  if (!before.paymentLabel && !after.paymentLabel) return [];
  return [
    [before.paymentLabel || 'sem forma', after.paymentLabel || 'sem forma'],
  ];
};

function keptInvoicePairs(
  before: InvoiceSnapshot,
  after: InvoiceSnapshot,
): ChangePair[] {
  const pairs: ChangePair[] = [];
  if (before.vendorName !== after.vendorName)
    pairs.push([before.vendorName, after.vendorName]);
  if (before.outsideCount !== after.outsideCount)
    pairs.push([`${before.outsideCount} fora`, `${after.outsideCount} fora`]);
  return pairs;
}

const invoicePairs: PairRule = (before, after) => {
  if (!before.invoice && after.invoice)
    return [['sem nota', `nota anexada (${invoiceSummary(after)})`]];
  if (before.invoice && !after.invoice) return [['com nota', 'nota tirada']];
  if (!before.invoice || !after.invoice) return [];
  return keptInvoicePairs(before.invoice, after.invoice);
};

const PAIR_RULES: PairRule[] = [
  amountPairs,
  typePairs,
  descriptionPairs,
  paymentPairs,
  invoicePairs,
];

function changePairs(
  before: ExpenseSnapshot,
  after: ExpenseSnapshot,
  types: ExpenseType[],
): ChangePair[] {
  return PAIR_RULES.flatMap((rule) => rule(before, after, types));
}

function changesText(
  before: ExpenseSnapshot,
  after: ExpenseSnapshot,
  types: ExpenseType[],
): string {
  const pairs = changePairs(before, after, types);
  if (pairs.length === 0)
    return 'sem mudanças de valor, tipo, descrição ou nota';
  return pairs.map(([was, now]) => `${was} → ${now}`).join(' · ');
}

function detailsText(event: ExpenseEvent, types: ExpenseType[]): string {
  const { details } = event;
  if (details.kind === 'CREATED') {
    const { expense } = details;
    const inv = invoiceSummary(expense);
    const withInv = inv ? ` · nota: ${inv}` : '';
    const desc = expense.description ? ` · ${expense.description}` : '';
    return `Lançado: ${formatMoney(expense.amount)} · ${typeNameOf(expense.expenseTypeId, types)}${desc}${withInv}`;
  }
  if (details.kind === 'EDITED') {
    return `Alterado: ${changesText(details.before, details.after, types)}`;
  }
  if (details.kind === 'CANCELED') {
    return details.reason ? `Cancelado: ${details.reason}` : 'Cancelado';
  }
  return 'Cancelamento desfeito';
}

/**
 * Um passo do histórico do gasto em uma linha, com o perfil de quem fez.
 *
 * @example eventText(event, types) // 'Alterado: R$ 50,00 → R$ 60,00 (admin)'
 */
export function eventText(event: ExpenseEvent, types: ExpenseType[]): string {
  const who = ROLE_LABEL[event.userRole];
  return `${detailsText(event, types)} (${who})`;
}
