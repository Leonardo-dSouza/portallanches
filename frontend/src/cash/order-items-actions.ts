// Ações da comanda (saíram de use-order-items.ts em 2026-12-13): cada uma recebe o contexto do
// render atual (linhas, campos e prévia), como as closures do hook faziam.
import type { Dispatch, SetStateAction } from 'react';
import { lineToAsk, pendingChoiceMessage } from './choice-prompt';
import type { ItemCommand } from './item-command';
import { applyEnter, applyPick, type EnterResult } from './item-enter';
import { chosenItem, optionsOf, type ItemPreview } from './item-preview';
import { changeAddon, setNote } from './line-addons';
import {
  choiceOptions,
  choiceSubject,
  firstPendingChoice,
  setChoice,
} from './line-choice';
import { setLineDiscount } from './line-merge';
import { toggleRemoval } from './line-removals';
import type { MenuItem } from './menu-lookup';
import {
  addLine,
  changeQuantity,
  restoreSavedLine,
  type DraftLine,
} from './order-lines';
import type { RemovalChoice } from './removal-lookup';
import { stockShortfallOnAdd, unitsOfProduct } from './stock-precheck';
import type {
  OnStockShortfall,
  OrderItemsState,
  PendingStockAdd,
} from './use-order-items';

/** O campo Item e o Qtd: texto, quantidade, opção ativa da lista e o aviso do último Enter. */
export interface ItemInput {
  quantity: string;
  text: string;
  active: number;
  problem: string | null;
  setQuantity(value: string): void;
  setText(value: string): void;
  startItem(text: string, quantity: string): void;
  setActive: Dispatch<SetStateAction<number>>;
  setProblem(message: string | null): void;
  clear(): void;
}

/** Tudo que as ações leem e mudam, do render atual. */
export interface ItemsContext {
  menu: MenuItem[];
  initial: DraftLine[];
  onShortfall?: OnStockShortfall;
  lines: DraftLine[];
  setLines: Dispatch<SetStateAction<DraftLine[]>>;
  askingId: number | null;
  setAskingId(id: number | null): void;
  input: ItemInput;
  command: ItemCommand;
  preview: ItemPreview;
}

/** Última opção que as setas alcançam na lista aberta. */
function lastOption(preview: ItemPreview): number {
  if (preview.kind === 'results') return preview.items.length - 1;
  if (preview.kind === 'choice') return preview.options.length - 1;
  return preview.kind === 'removals' ? preview.choices.length - 1 : 0;
}

function askFor(ctx: ItemsContext, line: DraftLine | undefined): void {
  if (!line) return;
  ctx.setAskingId(line.id);
  ctx.input.setActive(0);
}

/** Troca as linhas e, se entrou uma que pede o pão, abre a pergunta. */
function commitLines(ctx: ItemsContext, next: DraftLine[]): void {
  askFor(ctx, lineToAsk(ctx.lines, next, ctx.menu));
  ctx.setLines(next);
}

function askPending(ctx: ItemsContext): string | null {
  const line = firstPendingChoice(ctx.lines, ctx.menu, ctx.initial);
  if (!line) return null;
  askFor(ctx, line);
  const subject = choiceSubject(choiceOptions(ctx.menu, line));
  const message = pendingChoiceMessage(subject, line.name);
  ctx.input.setProblem(message);
  return message;
}

/** Barra a entrada que o estoque não cobre e abre o diálogo com o item pendente. */
function blocksForStock(
  ctx: ItemsContext,
  item: MenuItem,
  adding: number,
  pending: PendingStockAdd,
): boolean {
  if (!ctx.onShortfall || adding <= 0) return false;
  const shortfalls = stockShortfallOnAdd(
    item,
    adding,
    unitsOfProduct(ctx.lines, item.id),
    unitsOfProduct(ctx.initial, item.id),
  );
  if (shortfalls.length === 0) return false;
  ctx.onShortfall(shortfalls, pending);
  return true;
}

const productOf = (ctx: ItemsContext, productId: number) =>
  ctx.menu.find((m) => m.id === productId);

function quantityBlocked(
  ctx: ItemsContext,
  lineId: number,
  delta: number,
): boolean {
  const line = ctx.lines.find((l) => l.id === lineId);
  const item = line && productOf(ctx, line.productId);
  if (!item) return false;
  return blocksForStock(ctx, item, delta, {
    kind: 'delta',
    lineId,
    item,
    delta,
  });
}

/** O item da lista com a quantidade digitada ("2*coca"); adicional não passa pelo estoque. */
function pickBlocked(ctx: ItemsContext, item: MenuItem): boolean {
  if (ctx.preview.kind === 'addons') return false;
  const quantity = optionsOf(ctx.preview)?.quantity ?? 1;
  return blocksForStock(ctx, item, quantity, { kind: 'pick', item, quantity });
}

/** "+" no campo: mais uma unidade da última linha, se o estoque der. */
function adjustBlocked(ctx: ItemsContext): boolean {
  const { command } = ctx;
  if (command.kind !== 'adjust' || command.delta <= 0) return false;
  const last = ctx.lines.at(-1);
  return last !== undefined && quantityBlocked(ctx, last.id, command.delta);
}

function enterItem(ctx: ItemsContext): EnterResult {
  const picked = chosenItem(ctx.preview);
  if (adjustBlocked(ctx)) return 'problem';
  if (picked && pickBlocked(ctx, picked)) return 'problem';
  const outcome = applyEnter(ctx.command, ctx.preview, ctx.lines);
  if (outcome.result === 'problem') {
    ctx.input.setProblem(outcome.problem);
    return 'problem';
  }
  // Enter vazio segue para o pagamento só sem pão faltando (2026-11-08).
  if (outcome.result === 'done' && askPending(ctx)) return 'problem';
  commitLines(ctx, outcome.lines);
  if (outcome.result === 'added') ctx.input.clear();
  return outcome.result;
}

function pickItem(ctx: ItemsContext, item: MenuItem): void {
  if (pickBlocked(ctx, item)) return;
  commitLines(ctx, applyPick(ctx.preview, item, ctx.lines));
  ctx.input.clear();
}

function pickRemoval(ctx: ItemsContext, choice: RemovalChoice): void {
  const { preview } = ctx;
  if (preview.kind === 'removals')
    ctx.setLines((current) => toggleRemoval(current, preview.line.id, choice));
  ctx.input.clear();
}

function changeQuantityChecked(
  ctx: ItemsContext,
  lineId: number,
  delta: number,
): void {
  if (delta > 0 && quantityBlocked(ctx, lineId, delta)) return;
  ctx.setLines((current) => changeQuantity(current, lineId, delta));
}

function restoreLineChecked(ctx: ItemsContext, line: DraftLine): void {
  const item = productOf(ctx, line.productId);
  const pending: PendingStockAdd | null = item
    ? { kind: 'restore', line, item }
    : null;
  if (item && pending && blocksForStock(ctx, item, line.quantity, pending))
    return;
  ctx.setLines((current) => restoreSavedLine(current, line));
}

/** O caixa confirmou no diálogo do estoque: o que estava pendente entra. */
function confirmPendingAdd(ctx: ItemsContext, pending: PendingStockAdd): void {
  if (pending.kind === 'restore') {
    ctx.setLines((current) => restoreSavedLine(current, pending.line));
    return;
  }
  if (pending.kind === 'pick')
    commitLines(ctx, addLine(ctx.lines, pending.item, pending.quantity));
  else
    ctx.setLines((current) =>
      changeQuantity(current, pending.lineId, pending.delta),
    );
  ctx.input.clear();
}

function chooseOption(ctx: ItemsContext, index: number): boolean {
  const { preview } = ctx;
  const option = preview.kind === 'choice' ? preview.options[index] : null;
  if (!option || preview.kind !== 'choice') return false;
  ctx.setLines(setChoice(ctx.lines, preview.line.id, option));
  ctx.setAskingId(null);
  ctx.input.setActive(0);
  ctx.input.setProblem(null);
  return true;
}

function chooseFor(ctx: ItemsContext, lineId: number, option: MenuItem): void {
  ctx.setLines((current) => setChoice(current, lineId, option));
  if (lineId === ctx.askingId) ctx.setAskingId(null);
  ctx.input.setProblem(null);
}

type InputActions = Pick<
  OrderItemsState,
  | 'setQuantity'
  | 'startItem'
  | 'setText'
  | 'moveActive'
  | 'enter'
  | 'pick'
  | 'pickRemoval'
  | 'clearInput'
>;

/** O que o campo Item e o Qtd fazem. */
export function inputActionsOf(ctx: ItemsContext): InputActions {
  const { input, preview } = ctx;
  const clamp = (n: number) => Math.max(0, Math.min(n, lastOption(preview)));
  return {
    setQuantity: input.setQuantity,
    startItem: input.startItem,
    setText: input.setText,
    moveActive: (delta) => input.setActive((current) => clamp(current + delta)),
    enter: () => enterItem(ctx),
    pick: (item) => pickItem(ctx, item),
    pickRemoval: (choice) => pickRemoval(ctx, choice),
    clearInput: input.clear,
  };
}

type LineActions = Pick<
  OrderItemsState,
  | 'adjustLast'
  | 'changeQuantity'
  | 'changeAddon'
  | 'setNote'
  | 'toggleRemoval'
  | 'restoreLine'
  | 'setDiscount'
  | 'confirmPendingAdd'
  | 'reset'
>;

/** O que muda as linhas da comanda. */
export function lineActionsOf(ctx: ItemsContext): LineActions {
  const { setLines } = ctx;
  const last = ctx.lines.at(-1);
  return {
    adjustLast: (delta) => last && changeQuantityChecked(ctx, last.id, delta),
    changeQuantity: (lineId, delta) =>
      changeQuantityChecked(ctx, lineId, delta),
    changeAddon: (lineId, item, delta) =>
      setLines((current) => changeAddon(current, lineId, item, delta)),
    setNote: (lineId, text) =>
      setLines((current) => setNote(current, lineId, text)),
    toggleRemoval: (lineId, choice) =>
      setLines((current) => toggleRemoval(current, lineId, choice)),
    restoreLine: (line) => restoreLineChecked(ctx, line),
    setDiscount: (lineId, discount) =>
      setLines((current) => setLineDiscount(current, lineId, discount)),
    confirmPendingAdd: (pending) => confirmPendingAdd(ctx, pending),
    reset: (next) => {
      setLines(next);
      ctx.setAskingId(null);
      ctx.input.clear();
    },
  };
}

type ChoiceActions = Pick<
  OrderItemsState,
  'choose' | 'chooseFor' | 'skipChoice' | 'askPending'
>;

/** A pergunta da escolha (o pão, 2026-11-08). */
export function choiceActionsOf(ctx: ItemsContext): ChoiceActions {
  return {
    choose: (index) => chooseOption(ctx, index),
    chooseFor: (lineId, option) => chooseFor(ctx, lineId, option),
    skipChoice: () => {
      ctx.setAskingId(null);
      ctx.input.setActive(0);
    },
    askPending: () => askPending(ctx),
  };
}
