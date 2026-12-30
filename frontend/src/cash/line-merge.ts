import type { DraftDiscount } from './draft-discount';
import { maxParentQuantity, type DraftLine } from './order-lines';

/**
 * Produto, pão, adicionais, retiradas (em qualquer ordem) e observação: o que faz duas linhas
 * iguais (o mesmo lanche em pães diferentes fica em duas linhas, 2026-11-08).
 */
function lineKey(line: DraftLine): string {
  // Linha com desconto nunca se junta: o item igual lançado depois é pelo preço cheio, e somar
  // mudaria a conta do "Fechar por R$" (card 23, 2026-12-30).
  if (line.discount) return `desconto-${line.id}`;
  const addons = line.addons
    .map((addon) => `${addon.productId}x${addon.quantity}`)
    .sort()
    .join(',');
  const removals = line.removals.map((removal) => removal.supplyId).sort();
  const choice = line.choice?.productId ?? '';
  return `${line.productId}|${choice}|${addons}|${removals.join(',')}|${line.note}`;
}

/** Soma a linha na primeira igual que tiver espaço; o que não couber vira linha no fim. */
function mergeInto(merged: DraftLine[], line: DraftLine): DraftLine[] {
  const key = lineKey(line);
  let left = line.quantity;
  const next = merged.map((target) => {
    if (left === 0 || lineKey(target) !== key) return target;
    const taken = Math.min(left, maxParentQuantity(target) - target.quantity);
    left -= taken;
    return { ...target, quantity: target.quantity + taken };
  });
  return left > 0 ? [...next, { ...line, quantity: left }] : next;
}

/**
 * Junta as linhas idênticas da comanda antes de salvar (decisão do usuário, 2026-10-10): na
 * tela cada Enter é uma linha, para o adicional seguinte não vazar para outro item; no pedido,
 * "2× Açaí + leite em pó" fica numa linha só. Linhas diferentes ficam na ordem em que entraram.
 *
 * @example mergeIdenticalLines([coca1, salada1, coca2]).map((l) => l.quantity) // [2, 1]
 */
export function mergeIdenticalLines(lines: DraftLine[]): DraftLine[] {
  return lines.reduce(mergeInto, []);
}

/**
 * Dá (ou tira, com null) o desconto de um item. As linhas iguais se juntam nele: na comanda cada
 * clique é uma linha, e 6 cliques em Heineken são um item só para quem dá o desconto.
 *
 * @example setLineDiscount(seisCliquesHeineken, 1, aCusto).length // 1
 */
export function setLineDiscount(
  lines: DraftLine[],
  lineId: number,
  discount: DraftDiscount | null,
): DraftLine[] {
  const target = lines.find((line) => line.id === lineId);
  if (!target) return lines;
  const key = lineKey(target);
  const same = lines.filter((line) => lineKey(line) === key);
  const joined = mergeIdenticalLines(same).map((line) =>
    line.id === lineId ? { ...line, discount: discount ?? undefined } : line,
  );
  return lines.flatMap((line) => {
    if (line.id === same[0].id) return joined;
    return lineKey(line) === key ? [] : [line];
  });
}

/** As linhas pelo preço cheio (o pedido virou iFood). */
export const withoutDiscounts = (lines: DraftLine[]): DraftLine[] =>
  lines.map((line) => ({ ...line, discount: undefined }));
