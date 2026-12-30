import { useMemo, useState } from 'react';
import type { StockOutItem } from '../api/types';
import { choicePreview } from './choice-prompt';
import type { DraftDiscount } from './draft-discount';
import { parseItemCommand } from './item-command';
import type { EnterResult } from './item-enter';
import { previewOf, type ItemPreview } from './item-preview';
import { sellableMenu } from './line-choice';
import type { MenuItem } from './menu-lookup';
import {
  choiceActionsOf,
  inputActionsOf,
  lineActionsOf,
  type ItemInput,
  type ItemsContext,
} from './order-items-actions';
import type { DraftLine } from './order-lines';
import type { RemovalChoice } from './removal-lookup';

export type PendingStockAdd =
  | { kind: 'pick'; item: MenuItem; quantity: number }
  | { kind: 'delta'; lineId: number; item: MenuItem; delta: number }
  | { kind: 'restore'; line: DraftLine; item: MenuItem };

export type OnStockShortfall = (
  items: StockOutItem[],
  pending: PendingStockAdd,
) => void;

export interface OrderItemsState {
  lines: DraftLine[];
  /** Campo Qtd (só algarismos; '' = 1), que vale quando o Item não traz "2*". */
  quantity: string;
  setQuantity(text: string): void;
  /** Tecla que não é número no Qtd: o Item começa com `text` e o Qtd fica com `quantity`. */
  startItem(text: string, quantity: string): void;
  text: string;
  preview: ItemPreview;
  /** Aviso do último Enter que não deu certo (some ao digitar). */
  problem: string | null;
  setText(text: string): void;
  /** Setas na lista da busca. */
  moveActive(delta: 1 | -1): void;
  /** Enter no campo: 'added' pôs algo; 'done' = campo vazio (seguir para o pagamento). */
  enter(): EnterResult;
  /** Põe direto um item da lista (clique), com a quantidade digitada ("2*coca"). */
  pick(item: MenuItem): void;
  /** Clique numa opção do "-tomate": vale para a última linha e limpa o campo. */
  pickRemoval(choice: RemovalChoice): void;
  adjustLast(delta: 1 | -1): void;
  changeQuantity(lineId: number, delta: number): void;
  /** Põe (1) ou tira (-1) um adicional, por unidade, de uma linha. */
  changeAddon(lineId: number, item: MenuItem, delta: number): void;
  setNote(lineId: number, text: string): void;
  /** Tira o ingrediente da linha ou, se já saiu, devolve. */
  toggleRemoval(lineId: number, choice: RemovalChoice): void;
  /** Desfaz a saída de uma linha do pedido salvo (edição). */
  restoreLine(line: DraftLine): void;
  /** Dá, troca ou tira (null) o desconto de um item, juntando as linhas iguais a ele. */
  setDiscount(lineId: number, discount: DraftDiscount | null): void;
  /** Escolhe a opção `index` (tecla 1 = 0) na pergunta aberta; falso se não há essa opção. */
  choose(index: number): boolean;
  /** Põe ou troca a escolha de uma linha (painel F4). */
  chooseFor(lineId: number, option: MenuItem): void;
  /** Esc na pergunta: a linha fica pendente ("Escolha o pão" em vermelho). */
  skipChoice(): void;
  /** Abre a pergunta da 1ª linha pendente e devolve o aviso; null = nada falta. */
  askPending(): string | null;
  confirmPendingAdd(pending: PendingStockAdd): void;
  clearInput(): void;
  reset(lines: DraftLine[]): void;
}

const MAX_QUANTITY_DIGITS = 2;

/** O que o caixa digitou no Qtd: só algarismos, até 2. */
const onlyQuantityDigits = (value: string) =>
  value.replace(/\D/g, '').slice(0, MAX_QUANTITY_DIGITS);

/** Qtd vazio ou zero vale 1. */
const typedQuantity = (value: string) => Math.max(1, Number(value) || 1);

function useItemInput(): ItemInput {
  const [quantity, setQuantityState] = useState('');
  const [text, setTextState] = useState('');
  const [active, setActive] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  /** Novo texto no Item: a lista volta ao topo e o aviso some; o Qtd só muda se vier junto. */
  const restart = (nextText: string, nextQuantity?: string) => {
    setTextState(nextText);
    if (nextQuantity !== undefined) setQuantityState(nextQuantity);
    setActive(0);
    setProblem(null);
  };
  return {
    quantity,
    text,
    active,
    problem,
    setActive,
    setProblem,
    setQuantity: (value) => setQuantityState(onlyQuantityDigits(value)),
    setText: (value) => restart(value),
    startItem: restart,
    clear: () => restart('', ''),
  };
}

function useItemsContext(
  menu: MenuItem[],
  initial: DraftLine[],
  onShortfall: OnStockShortfall | undefined,
): ItemsContext {
  const [lines, setLines] = useState(initial);
  // A linha cuja escolha (o pão, 2026-11-08) está sendo perguntada; null = nenhuma.
  const [askingId, setAskingId] = useState<number | null>(null);
  const input = useItemInput();
  const sellable = useMemo(() => sellableMenu(menu), [menu]);
  const command = parseItemCommand(input.text, typedQuantity(input.quantity));
  const asking = lines.find((line) => line.id === askingId);
  const preview =
    choicePreview(menu, asking, input.active) ??
    previewOf(command, sellable, input.active, lines.at(-1));
  const state = { lines, setLines, askingId, setAskingId };
  return { menu, initial, onShortfall, ...state, input, command, preview };
}

/**
 * Linhas da comanda, o campo Qtd e o campo "Item" (número, artesanal com ponto, quantidade
 * com * ou nome).
 *
 * @example const items = useOrderItems(menu, []); items.setText('9'); items.enter();
 */
export function useOrderItems(
  menu: MenuItem[],
  initial: DraftLine[],
  onShortfall?: OnStockShortfall,
): OrderItemsState {
  const ctx = useItemsContext(menu, initial, onShortfall);
  const { lines, preview, input } = ctx;
  const { quantity, text, problem } = input;
  return {
    lines,
    quantity,
    text,
    preview,
    problem,
    ...inputActionsOf(ctx),
    ...lineActionsOf(ctx),
    ...choiceActionsOf(ctx),
  };
}
