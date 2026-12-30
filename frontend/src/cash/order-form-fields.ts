// Os campos da comanda (saíram de use-order-form.ts em 2026-12-13): o que cada tecla e campo muda
// nos valores, e o que a tela lê do contexto.
import { flushSync } from 'react-dom';
import { errorMessage } from '../api/error-message';
import type { DeliveryZone, OrderType, PaymentMethod } from '../api/types';
import { withoutDiscounts } from './line-merge';
import { menuForType, repricedLines, samePriceList } from './menu-price-list';
import { draftTotals, isFreeOrder } from './order-discount-totals';
import type { OrderFormContext } from './order-form-submit';
import {
  findZone,
  withOrderField,
  type OrderFormValues,
} from './order-form-values';
import { prepaidByDefault } from './prepaid';
import type { OrderFormState } from './use-order-form';

const IFOOD_DROPPED_DISCOUNTS =
  'O iFood não aceita desconto: os descontos desta comanda saíram.';

/** Os itens ficam e os descontos saem: sem o aviso, o total subia sem explicação. */
function warnDroppedDiscounts(ctx: OrderFormContext): void {
  if (draftTotals(ctx.values, ctx.allLines).discountCents === 0) return;
  ctx.setNotice(IFOOD_DROPPED_DISCOUNTS);
}

/** Entre listas de preço (iFood ⇄ balcão/entrega), as linhas digitadas vão para o preço novo. */
function repriceFor(ctx: OrderFormContext, next: OrderType): void {
  if (samePriceList(ctx.values.type, next)) return;
  const menu = menuForType(ctx.args.menu, next);
  const lines = repricedLines(ctx.items.lines, menu);
  if (next === 'IFOOD') warnDroppedDiscounts(ctx);
  // O iFood não tem desconto: a API recusaria o pedido.
  ctx.items.reset(next === 'IFOOD' ? withoutDiscounts(lines) : lines);
}

/** Trocar a forma de pagamento põe o PAGO padrão dela. */
function withTypedField(
  current: OrderFormValues,
  field: keyof OrderFormValues,
  value: string,
  args: { zones: DeliveryZone[]; methods: PaymentMethod[] },
): OrderFormValues {
  const next = withOrderField(current, field, value, args.zones);
  if (field !== 'paymentMethodId') return next;
  return { ...next, prepaid: prepaidByDefault(value, args.methods) };
}

function setField(
  ctx: OrderFormContext,
  field: keyof OrderFormValues,
  value: string,
): void {
  ctx.customer.typed(field, value);
  if (field === 'type') repriceFor(ctx, value as OrderType);
  ctx.setValues((current) => withTypedField(current, field, value, ctx.args));
}

function toggleType(ctx: OrderFormContext): void {
  const next = ctx.values.type === 'COUNTER' ? 'DELIVERY' : 'COUNTER';
  const { zones, focus } = ctx.args;
  repriceFor(ctx, next);
  // O Nome do cliente só existe depois de renderizar a entrega: grava o tipo antes de focar.
  flushSync(() =>
    ctx.setValues((current) => withOrderField(current, 'type', next, zones)),
  );
  (next === 'DELIVERY' ? focus.customerName : focus.entry).current?.focus();
}

function toggleDining(ctx: OrderFormContext): void {
  if (ctx.values.type !== 'COUNTER') return;
  ctx.setValues((current) => ({
    ...current,
    diningOption: current.diningOption === 'TAKEAWAY' ? 'EAT_IN' : 'TAKEAWAY',
  }));
}

/** Escolheu a tecla Fiado no balcão: o nome já digitado vira o nome do cliente. */
function chooseFiado(ctx: OrderFormContext): void {
  ctx.setValues((current) =>
    current.type === 'COUNTER' && !current.customerName.trim()
      ? { ...current, customerName: current.counterName }
      : current,
  );
}

async function lookupName(ctx: OrderFormContext): Promise<void> {
  try {
    await ctx.customer.lookupName(ctx.values);
  } catch (failure) {
    ctx.setError(errorMessage(failure));
  }
}

type FieldActions = Pick<
  OrderFormState,
  | 'setField'
  | 'toggleType'
  | 'toggleDining'
  | 'setDeliveryCode'
  | 'setPrepaid'
  | 'chooseFiado'
  | 'chooseCustomer'
  | 'lookupName'
>;

/**
 * O que os campos e as teclas F2/F3 do formulário fazem.
 *
 * @example const { toggleType } = fieldActionsOf(ctx); toggleType();
 */
export function fieldActionsOf(ctx: OrderFormContext): FieldActions {
  const { setValues } = ctx;
  return {
    setField: (field, value) => setField(ctx, field, value),
    toggleType: () => toggleType(ctx),
    toggleDining: () => toggleDining(ctx),
    setDeliveryCode: (on) => setValues((v) => ({ ...v, deliveryCode: on })),
    setPrepaid: (on) => setValues((v) => ({ ...v, prepaid: on })),
    chooseFiado: () => chooseFiado(ctx),
    chooseCustomer: ctx.customer.choose,
    lookupName: () => lookupName(ctx),
  };
}

/** Bairro digitado que não existe: a entrega cadastra ao salvar. */
function newZoneNameOf(
  values: OrderFormValues,
  zones: DeliveryZone[],
): string | null {
  const typedZone = values.neighborhood.trim();
  if (values.type !== 'DELIVERY' || !typedZone) return null;
  return findZone(zones, typedZone) ? null : typedZone;
}

type OrderView = Pick<
  OrderFormState,
  | 'values'
  | 'items'
  | 'error'
  | 'notice'
  | 'saving'
  | 'newZoneName'
  | 'fiado'
  | 'menu'
  | 'mode'
>;

/**
 * O que a comanda mostra.
 *
 * @example orderViewOf(ctx).newZoneName // 'Jardim Novo'
 */
export function orderViewOf(ctx: OrderFormContext): OrderView {
  const { values, items, error, notice, fiado, menu, mode } = ctx;
  const newZoneName = newZoneNameOf(values, ctx.args.zones);
  const saving = ctx.lock.saving;
  return {
    values,
    items,
    error,
    notice,
    saving,
    newZoneName,
    fiado,
    menu,
    mode,
  };
}

type OrderPanels = Pick<
  OrderFormState,
  | 'knownCustomer'
  | 'knownCustomerId'
  | 'customerChoices'
  | 'baseLines'
  | 'savedLines'
  | 'retry'
  | 'homonym'
  | 'stockOut'
  | 'split'
  | 'totals'
  | 'free'
>;

/**
 * O cliente achado e as janelas (senha, homônimo, estoque, dividir) da comanda.
 *
 * @example orderPanelsOf(ctx).knownCustomer // true
 */
export function orderPanelsOf(ctx: OrderFormContext): OrderPanels {
  const { known, candidates } = ctx.customer;
  return {
    knownCustomer: known !== null,
    knownCustomerId: known?.id ?? null,
    customerChoices: candidates,
    baseLines: ctx.baseLines,
    savedLines: ctx.savedLines,
    retry: ctx.retry,
    homonym: ctx.homonym,
    stockOut: ctx.stockOut.stockOut,
    split: ctx.split,
    totals: draftTotals(ctx.values, ctx.allLines),
    free: isFreeOrder(ctx.values, ctx.allLines),
  };
}
