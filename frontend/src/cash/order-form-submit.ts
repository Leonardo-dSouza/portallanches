// O salvar da comanda (saiu de use-order-form.ts em 2026-12-13): cada passo recebe o contexto do
// render em que o caixa apertou Salvar, como as closures do hook faziam.
import type { Dispatch, SetStateAction } from 'react';
import { errorMessage } from '../api/error-message';
import type { Order, SavedOrder } from '../api/types';
import type { ManagerRetry } from '../manager/use-manager-retry';
import { receiptAfterSave, printSafely } from '../print/print-decision';
import type { TicketSettings } from '../print/ticket-settings';
import {
  addressDiffersFromRecord,
  applyHomonymAnswer,
  recordAddressLabel,
  typedAddressLabel,
} from './homonym-address';
import type { MenuItem } from './menu-lookup';
import { addOnProblem, withAddOnParts } from './order-form-split';
import {
  buildOrderRequest,
  EMPTY_ORDER_FORM,
  type OrderFormValues,
  type OrderRequest,
} from './order-form-values';
import type { DraftLine } from './order-lines';
import { missingPaymentMode } from './payment-choice';
import { saveOrderRequest } from './save-order';
import { shortfallNotice } from './stock-notice';
import type { CustomerLookup, ResolvedCustomer } from './use-customer-lookup';
import type { HomonymQuestion } from './use-homonym-question';
import type { OrderFormState, UseOrderFormArgs } from './use-order-form';
import type { OrderItemsState } from './use-order-items';
import { stockOutItemsOf, type OrderStockOut } from './use-order-stock-out';
import type { SplitFormState } from './use-split-payment';

/** A trava do Salvar: o estado para a tela e a `ref` que barra o duplo envio já no clique. */
export interface SavingLock {
  saving: boolean;
  isLocked(): boolean;
  lock(): void;
  release(): void;
}

/** Tudo que o formulário lê e muda, do render atual. */
export interface OrderFormContext {
  args: UseOrderFormArgs;
  mode: OrderFormState['mode'];
  /** O pedido acrescentado ou editado; null no pedido novo. */
  targetOrder: Order | null;
  baseLines: DraftLine[];
  savedLines: DraftLine[];
  values: OrderFormValues;
  setValues: Dispatch<SetStateAction<OrderFormValues>>;
  error: string | null;
  setError(message: string | null): void;
  notice: string | null;
  setNotice(message: string | null): void;
  menu: MenuItem[];
  items: OrderItemsState;
  stockOut: OrderStockOut;
  customer: CustomerLookup;
  split: SplitFormState;
  /** As linhas antigas (acréscimo) e as digitadas. */
  allLines: DraftLine[];
  fiado: boolean;
  lock: SavingLock;
  retry: ManagerRetry;
  homonym: HomonymQuestion;
  ticket: TicketSettings;
}

/** Comanda em branco: balcão, sem itens nem pagamento, foco no Qtd. */
function blankForm(ctx: OrderFormContext): void {
  ctx.setValues(EMPTY_ORDER_FORM);
  ctx.items.reset([]);
  ctx.customer.reset();
  ctx.setError(null);
  ctx.split.resetAddOn();
  ctx.args.focus.entry.current?.focus();
}

/**
 * Limpar tudo (2026-10-15): a comanda volta ao começo, como depois de salvar; no acréscimo só
 * as linhas novas saem.
 *
 * @example clearAll(ctx)
 */
export function clearAll(ctx: OrderFormContext): void {
  ctx.setNotice(null);
  if (ctx.mode !== 'add') return blankForm(ctx);
  ctx.items.reset([]);
  ctx.setError(null);
  ctx.args.focus.entry.current?.focus();
}

/** O fiado do balcão procura o cliente antes de gravar (Enter direto no Nome do cliente). */
async function customerToSave(
  ctx: OrderFormContext,
): Promise<ResolvedCustomer | null> {
  const { values, customer } = ctx;
  if (values.type !== 'COUNTER' || !ctx.fiado)
    return { known: customer.known, values };
  try {
    return await customer.resolve(values);
  } catch (failure) {
    ctx.setError(errorMessage(failure));
    return null;
  }
}

/** Pedido novo inteiro, ou de novo na edição que mexe nos itens (ver `receiptAfterSave`); erro vira aviso. */
function printAfterSave(ctx: OrderFormContext, saved: SavedOrder): void {
  const { args } = ctx;
  if (!args.autoPrint) return;
  const day = {
    paymentMethods: args.methods,
    zones: args.zones,
    ticket: ctx.ticket,
    menu: args.menu,
  };
  const receipt = receiptAfterSave(saved, ctx.targetOrder, day, ctx.mode);
  const problem = receipt && printSafely(args.printer, receipt);
  if (problem) ctx.setNotice(problem);
}

/** + Item em pedido dividido: a forma do acréscimo entra nas partes (card 2); null = erro. */
function withAddOn(
  ctx: OrderFormContext,
  typed: OrderFormValues,
): OrderFormValues | null {
  const target = ctx.args.adding ?? null;
  const { addedCents, addOn } = ctx.split;
  const problem = addOnProblem(target, addedCents, addOn, ctx.args.methods);
  if (problem) {
    ctx.setError(problem);
    return null;
  }
  return withAddOnParts(typed, target, addedCents, addOn);
}

/** O pedido para gravar; o erro de validação vira o aviso do formulário (null). */
function requestOf(
  ctx: OrderFormContext,
  resolved: ResolvedCustomer,
): OrderRequest | null {
  const formValues = withAddOn(ctx, resolved.values);
  if (!formValues) return null;
  const { zones, methods } = ctx.args;
  const built = buildOrderRequest(
    formValues,
    ctx.allLines,
    zones,
    resolved.known,
    methods,
  );
  const problem = built.ok
    ? missingPaymentMode(formValues, methods)
    : built.error;
  if (problem) ctx.setError(problem);
  return built.ok && !problem ? built.request : null;
}

/**
 * S5-11 (2026-11-06): o cliente achado pelo nome pode ser um homônimo. Com outra rua, número
 * ou bairro, a janela pergunta antes de gravar, e o salvar segue com a resposta.
 */
function asksHomonym(
  ctx: OrderFormContext,
  resolved: ResolvedCustomer,
): boolean {
  const { known } = resolved;
  const { zones } = ctx.args;
  if (ctx.values.type !== 'DELIVERY' || !ctx.customer.byName || !known)
    return false;
  if (!addressDiffersFromRecord(known, resolved.values, zones)) return false;
  const view = {
    name: known.name,
    recordAddress: recordAddressLabel(known, zones),
    typedAddress: typedAddressLabel(resolved.values),
  };
  // Solta a trava enquanto a janela do homônimo espera a resposta do caixa.
  ctx.lock.release();
  ctx.homonym.ask(view, (answer) => {
    void saveResolved(ctx, applyHomonymAnswer(resolved, answer));
  });
  return true;
}

/** Gravou: limpa o diálogo do estoque, avisa a venda além do saldo e abre a próxima comanda. */
function afterSaved(ctx: OrderFormContext, saved: SavedOrder): void {
  ctx.stockOut.clear();
  // A venda sai mesmo além do saldo; o aviso fica até o próximo pedido salvo.
  ctx.setNotice(shortfallNotice(saved.stockShortfalls));
  // Próxima comanda do monte: tudo limpo (inclusive o pagamento, para não herdar o
  // da anterior sem perceber), balcão e foco no Qtd.
  blankForm(ctx);
  ctx.args.onSaved(saved);
  printAfterSave(ctx, saved);
}

const givesDiscount = ({ input }: OrderRequest): boolean =>
  Boolean(input.discount) || input.items.some((item) => Boolean(item.discount));

/** O que o código do gerente libera ao salvar; com desconto, a liberação da janela venceu. */
function managerReason(ctx: OrderFormContext, request: OrderRequest): string {
  if (givesDiscount(request)) return 'Salvar com desconto';
  return `Salvar o #${ctx.targetOrder?.dayNumber}: baixa o valor ou troca a forma de pagamento`;
}

async function saveRequest(
  ctx: OrderFormContext,
  request: OrderRequest,
): Promise<void> {
  const persist = async (managerPassword?: string): Promise<void> => {
    try {
      const id = ctx.targetOrder?.id ?? null;
      const cash = ctx.args.cash;
      afterSaved(
        ctx,
        await saveOrderRequest(cash, id, request, managerPassword),
      );
    } catch (failure) {
      const shortfall = stockOutItemsOf(failure);
      if (!shortfall) throw failure;
      ctx.stockOut.openSave(shortfall, () => persist(managerPassword));
    }
  };
  // Fora da trava, baixar o valor ou trocar a forma pede a senha do admin (2026-10-15).
  await ctx.retry.run(persist, managerReason(ctx, request));
}

async function saveResolved(
  ctx: OrderFormContext,
  resolved: ResolvedCustomer,
): Promise<void> {
  ctx.lock.lock();
  try {
    const request = requestOf(ctx, resolved);
    if (request) await saveRequest(ctx, request);
  } finally {
    ctx.lock.release();
  }
}

/** O que impede o Salvar antes de começar; null = pode seguir. */
function submitProblem(ctx: OrderFormContext): string | null {
  if (ctx.mode === 'add' && ctx.items.lines.length === 0)
    return 'Digite o item a acrescentar';
  // Artesanal sem o pão (2026-11-08): a pergunta reabre e nada é gravado.
  return ctx.items.askPending();
}

/**
 * O Salvar da comanda: confere, acha o cliente do fiado, pergunta o homônimo e grava.
 *
 * @example await submitOrder(ctx)
 */
export async function submitOrder(ctx: OrderFormContext): Promise<void> {
  if (ctx.lock.isLocked()) return;
  const problem = submitProblem(ctx);
  if (problem) return ctx.setError(problem);
  ctx.lock.lock();
  try {
    const resolved = await customerToSave(ctx);
    if (!resolved || !requestOf(ctx, resolved)) return ctx.lock.release();
    if (!asksHomonym(ctx, resolved)) await saveResolved(ctx, resolved);
  } catch (failure) {
    ctx.lock.release();
    ctx.setError(errorMessage(failure));
  }
}
