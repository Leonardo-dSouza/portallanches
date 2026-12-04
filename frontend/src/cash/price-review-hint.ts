import {
  centsToMoney,
  formatMoney,
  moneyToCents,
  toApiMoney,
} from '../api/money';

/**
 * Aviso do "Preço a conferir" na edição (2026-12-04): diz ao admin o que falta para a soma
 * das linhas bater com o Valor do gasto. Sem itens ou com a soma certa, null.
 *
 * @example priceReviewHint(['69,60', ''], '160,20') // 'Falta o valor de 1 item. …'
 */
export function priceReviewHint(
  lineAmounts: readonly string[],
  typedTotal: string,
): string | null {
  if (lineAmounts.length === 0) return null;
  const total = toApiMoney(typedTotal);
  if (total === null) return null;
  const parsed = lineAmounts.map((typed) => toApiMoney(typed));
  const missing = parsed.filter((amount) => amount === null).length;
  if (missing > 0)
    return `Falta o valor de ${missing} ${missing === 1 ? 'item' : 'itens'}: preencha para a soma bater com o gasto (${formatMoney(total)}).`;
  const sumCents = parsed.reduce((sum, a) => sum + moneyToCents(a ?? '0'), 0);
  if (sumCents === moneyToCents(total)) return null;
  return `A soma dos itens (${formatMoney(centsToMoney(sumCents))}) não bate com o gasto (${formatMoney(total)}): ajuste o valor dos itens.`;
}
