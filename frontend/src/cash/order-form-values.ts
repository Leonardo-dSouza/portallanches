import { toApiMoney } from '../api/money';
import type {
  Customer,
  DeliveryZone,
  DiningOption,
  Order,
  OrderInput,
  OrderType,
  PaymentMethod,
  PaymentMode,
} from '../api/types';
import {
  buildCounterCustomerDraft,
  buildCustomerDraft,
  type CustomerDraft,
  type CustomerFields,
} from './customer-draft';
import { itemsRequestOf, NO_ITEMS_ERROR } from './item-request';
import { toNeighborhoodKey } from './neighborhood-key';
import { orderDiscountFields } from './discount-request';
import {
  discountProblem,
  draftTotals,
  NO_DISCOUNT,
  savedOrderDiscount,
  type FormDiscount,
} from './order-discount-totals';
import type { DraftLine } from './order-lines';
import { isFiadoChoice, OPEN_ACCOUNT, SPLIT } from './payment-choice';
import { prepaidAllowed } from './prepaid';
import {
  firstSplitProblem,
  isSplitOrder,
  toApiPaymentParts,
  toSplitPartDrafts,
  type SplitPartDraft,
} from './split-payment';

/** Campos do formulário como o caixa os digita (tudo texto); os itens ficam em `DraftLine[]`. */
export interface OrderFormValues extends CustomerFields {
  type: OrderType;
  /** Opção de consumo no balcão (2026-11-08: COMER ou VIAGEM). */
  diningOption: DiningOption;
  /** Id da forma, `OPEN_ACCOUNT` (conta aberta no balcão) ou vazio. */
  paymentMethodId: string;
  /** Nome no balcão (opcional; obrigatório na conta aberta). */
  counterName: string;
  /** "Troco para" da entrega em dinheiro, como digitado. */
  changeFor: string;
  /** Meio na maquininha; vazio nas outras formas (ou enquanto o caixa não escolheu). */
  paymentMode: PaymentMode | '';
  neighborhood: string;
  fee: string;
  /**
   * Código de entrega neste pedido (2026-11-21): vem do bairro e o caixa troca, porque bairros
   * como a Pousada do Vale misturam condomínio e casa.
   */
  deliveryCode: boolean;
  /** "Pagar em" do fiado (`AAAA-MM-DD`); '' = sem data. Só vai na forma fiado. */
  fiadoDueDate: string;
  /** Partes digitadas do pagamento dividido (card 2, 2026-11-08: vazio = uma forma). */
  splitParts: SplitPartDraft[];
  /** Nº do pedido no app do iFood (2026-11-23); só no tipo IFOOD. */
  ifoodCode: string;
  /** Entrega marcada como já paga (2026-11-25: motoboy não cobra). */
  prepaid: boolean;
  /** Desconto do pedido todo, motivo e liberação (card 23); ausente = nunca aberto. */
  discount?: FormDiscount;
}

export interface NewZone {
  neighborhood: string;
  fee: string;
}

/**
 * O que gravar, em ordem: bairro novo (`newZone`), cliente (`customer`, na entrega e no fiado do
 * balcão) e o pedido. `zoneId` é o bairro já cadastrado; null quando é bairro novo ou balcão (no
 * fiado do balcão, o bairro que o cliente achado já tinha).
 */
export interface OrderRequest {
  newZone: NewZone | null;
  zoneId: number | null;
  customer: CustomerDraft | null;
  input: OrderInput;
}

export type BuildResult =
  { ok: true; request: OrderRequest } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false, error }) as const;

export const EMPTY_ORDER_FORM: OrderFormValues = {
  type: 'COUNTER',
  diningOption: 'TAKEAWAY',
  paymentMethodId: '',
  counterName: '',
  changeFor: '',
  paymentMode: '',
  neighborhood: '',
  fee: '',
  deliveryCode: false,
  customerName: '',
  street: '',
  houseNumber: '',
  reference: '',
  fiadoDueDate: '',
  splitParts: [],
  ifoodCode: '',
  prepaid: false,
};

export const typedMoney = (apiMoney: string): string =>
  apiMoney.replace('.', ',');

type CustomerFormFields = Pick<
  OrderFormValues,
  'counterName' | 'customerName' | 'street' | 'houseNumber' | 'reference'
>;

function customerFormFields(order: Order): CustomerFormFields {
  // O balcão com cliente (fiado) mostra o cliente; sem ele, o nome digitado no balcão. O iFood
  // guarda o nome do cliente do app no mesmo campo do nome do balcão.
  const isCounter =
    (order.type === 'COUNTER' || order.type === 'IFOOD') &&
    order.customerId === null;
  const name = order.customerName ?? '';
  return {
    counterName: isCounter ? name : '',
    customerName: isCounter ? '' : name,
    street: order.customerStreet ?? '',
    houseNumber: order.customerNumber ?? '',
    reference: order.customerReference ?? '',
  };
}

/** Troco e taxa voltam como o caixa digita (com vírgula); a taxa só vale na entrega. */
function typedMoneyFields(
  order: Order,
): Pick<OrderFormValues, 'changeFor' | 'fee'> {
  return {
    changeFor: order.changeFor ? typedMoney(order.changeFor) : '',
    fee:
      order.type === 'DELIVERY' && order.deliveryFee
        ? typedMoney(order.deliveryFee)
        : '',
  };
}

function savedDiscountField(order: Order): Pick<OrderFormValues, 'discount'> {
  const discount = savedOrderDiscount(order);
  return discount ? { discount } : {};
}

/** Preenche o formulário com um pedido existente, para edição. */
export function formValuesOf(
  order: Order,
  zones: DeliveryZone[],
): OrderFormValues {
  const zone = zones.find((z) => z.id === order.deliveryZoneId);
  return {
    // Pedido importado não tem tipo nem pagamento: o caixa escolhe ao corrigir.
    type: order.type ?? 'COUNTER',
    diningOption: order.diningOption ?? 'TAKEAWAY',
    paymentMethodId: paymentChoiceOf(order),
    paymentMode: order.paymentMode ?? '',
    neighborhood: zone?.neighborhood ?? '',
    deliveryCode: order.deliveryCode !== null,
    fiadoDueDate: order.fiadoDueDate ?? '',
    splitParts: isSplitOrder(order)
      ? toSplitPartDrafts(order.paymentParts)
      : [],
    ifoodCode: order.ifoodCode ?? '',
    prepaid: order.prepaid ?? false,
    ...savedDiscountField(order),
    ...customerFormFields(order),
    ...typedMoneyFields(order),
  };
}

/** Tecla do pagamento de um pedido gravado: a conta aberta vira a tecla Aberto. */
function paymentChoiceOf(order: Order): string {
  // A forma do iFood é sempre a dele, gravada pela API: o formulário não tem tecla para ela.
  if (order.type === 'IFOOD') return '';
  if (isSplitOrder(order)) return SPLIT;
  if (order.paymentMethodId !== null) return String(order.paymentMethodId);
  return order.type === 'COUNTER' ? OPEN_ACCOUNT : '';
}

/**
 * O que o bairro preenche: a taxa padrão e o código de entrega (bairro novo: sem taxa e sem
 * código, porque nasce desligado).
 *
 * @example zoneDefaults(colinas) // { fee: '5,00', deliveryCode: true }
 */
export function zoneDefaults(
  zone: DeliveryZone | undefined,
): Pick<OrderFormValues, 'fee' | 'deliveryCode'> {
  return {
    fee: zone ? typedMoney(zone.fee) : '',
    deliveryCode: zone?.requiresDeliveryCode ?? false,
  };
}

export function findZone(zones: DeliveryZone[], typed: string) {
  const key = toNeighborhoodKey(typed);
  return zones.find((zone) => zone.neighborhoodKey === key);
}

/**
 * Valor digitado num campo. Ao mudar o bairro, a taxa e o código de entrega voltam ao padrão
 * dele (ver `zoneDefaults`); ao mudar a forma de pagamento, o meio escolhido (era da maquininha anterior) é limpo.
 *
 * @example withOrderField(values, 'neighborhood', 'Centro', zones).fee // '5,00'
 */
export function withOrderField(
  values: OrderFormValues,
  field: keyof OrderFormValues,
  value: string,
  zones: DeliveryZone[],
): OrderFormValues {
  if (field === 'paymentMethodId')
    return {
      ...values,
      paymentMethodId: value,
      paymentMode: '',
      changeFor: '',
      splitParts: value === SPLIT ? values.splitParts : [],
    };
  if (field === 'type') return withOrderType(values, value as OrderType);
  if (field !== 'neighborhood') return { ...values, [field]: value };
  const zone = findZone(zones, value);
  return { ...values, neighborhood: value, ...zoneDefaults(zone) };
}

/** O pagamento todo em branco: o pedido do iFood não escolhe forma (2026-11-23). */
const NO_PAYMENT: Pick<
  OrderFormValues,
  | 'paymentMethodId'
  | 'paymentMode'
  | 'changeFor'
  | 'splitParts'
  | 'fiadoDueDate'
> = {
  paymentMethodId: '',
  paymentMode: '',
  changeFor: '',
  splitParts: [],
  fiadoDueDate: '',
};

/**
 * Trocar o tipo: a entrega não fica aberta, então o Aberto do balcão sai; o iFood apaga o
 * pagamento escolhido, e sair dele apaga o nº do app.
 *
 * @example withOrderType({ ...values, paymentMethodId: '2' }, 'IFOOD').paymentMethodId // ''
 */
function withOrderType(
  values: OrderFormValues,
  type: OrderType,
): OrderFormValues {
  const prepaid = type === 'DELIVERY' ? values.prepaid : false;
  if (type === 'IFOOD')
    return {
      ...values,
      ...NO_PAYMENT,
      type,
      prepaid: false,
      // O iFood não tem desconto (a API recusa).
      ...(values.discount && {
        discount: { ...NO_DISCOUNT, saved: values.discount.saved },
      }),
    };
  const leavesOpen =
    type === 'DELIVERY' && values.paymentMethodId === OPEN_ACCOUNT;
  return {
    ...values,
    type,
    prepaid,
    ifoodCode: '',
    ...(leavesOpen && { paymentMethodId: '' }),
  };
}

interface ZoneChoice {
  newZone: NewZone | null;
  zoneId: number | null;
  deliveryFee: string | null;
}

type ZoneResult = { ok: true; zone: ZoneChoice } | { ok: false; error: string };

/** Bairro digitado: conhecido (com taxa sobrescrita opcional) ou novo (a taxa vira o padrão). */
function chooseZone(
  values: OrderFormValues,
  zones: DeliveryZone[],
): ZoneResult {
  const neighborhood = values.neighborhood.trim();
  if (!neighborhood) return { ok: false, error: 'Informe o bairro da entrega' };
  const typedFee = values.fee.trim();
  const fee = typedFee ? toApiMoney(typedFee) : null;
  if (typedFee && fee === null)
    return fail(`Taxa inválida "${values.fee}": digite só números (ex.: 8,00)`);
  const zone = findZone(zones, neighborhood);
  if (!zone) {
    if (fee === null)
      return fail(`Informe a taxa do bairro novo "${neighborhood}"`);
    const newZone = { neighborhood, fee };
    return { ok: true, zone: { newZone, zoneId: null, deliveryFee: null } };
  }
  if (!zone.active) return fail(`O bairro "${zone.neighborhood}" está inativo`);
  const override = fee !== null && fee !== zone.fee ? fee : null;
  return {
    ok: true,
    zone: { newZone: null, zoneId: zone.id, deliveryFee: override },
  };
}

type DeliveryPayment =
  | { ok: true; fields: Pick<OrderInput, 'prepaid' | 'changeFor'> }
  | { ok: false; error: string };

/** Entrega já paga não leva troco; a outra leva o troco digitado, que tem que ser número. */
function deliveryPaymentOf(
  values: OrderFormValues,
  methods: PaymentMethod[],
): DeliveryPayment {
  const prepaid = values.prepaid && prepaidAllowed(values, methods);
  if (prepaid) return { ok: true, fields: { prepaid } };
  const changeFor = typedChangeFor(values.changeFor);
  if (changeFor === undefined)
    return fail(
      `Troco inválido "${values.changeFor}": digite só números (ex.: 50,00)`,
    );
  return { ok: true, fields: { prepaid, ...(changeFor && { changeFor }) } };
}

function deliveryRequest(
  base: OrderInput,
  values: OrderFormValues,
  zones: DeliveryZone[],
  known: Customer | null,
  methods: PaymentMethod[],
): BuildResult {
  const chosen = chooseZone(values, zones);
  if (!chosen.ok) return chosen;
  const { newZone, zoneId, deliveryFee } = chosen.zone;
  const customer = buildCustomerDraft(values, known, zoneId);
  if (!customer.ok) return customer;
  const payment = deliveryPaymentOf(values, methods);
  if (!payment.ok) return payment;
  const input: OrderInput = {
    ...base,
    requiresDeliveryCode: values.deliveryCode,
    ...payment.fields,
    ...(deliveryFee !== null && { deliveryFee }),
  };
  return {
    ok: true,
    request: { newZone, zoneId, customer: customer.draft, input },
  };
}

/** A forma de pagamento no corpo: as partes no Dividir (card 2), a forma única nos outros. */
function paymentFields(values: OrderFormValues): Partial<OrderInput> {
  if (values.paymentMethodId === SPLIT)
    return { paymentParts: toApiPaymentParts(values.splitParts) };
  const open = values.paymentMethodId === OPEN_ACCOUNT;
  return {
    paymentMethodId: open ? null : Number(values.paymentMethodId),
    ...(values.paymentMode && { paymentMode: values.paymentMode }),
  };
}

/** O corpo comum ao balcão e à entrega: itens, tipo, consumo, pagamento e o "Pagar em". */
function baseOrderInput(
  values: OrderFormValues,
  lines: DraftLine[],
  methods: PaymentMethod[],
): OrderInput {
  const fiado = isFiadoChoice(values.paymentMethodId, methods);
  return {
    items: itemsRequestOf(lines, values.discount?.saved),
    type: values.type,
    ...(values.type === 'COUNTER' && { diningOption: values.diningOption }),
    ...paymentFields(values),
    ...(fiado && values.fiadoDueDate && { fiadoDueDate: values.fiadoDueDate }),
    ...orderDiscountFields(values.discount),
  };
}

/**
 * O total da comanda agora (itens − descontos + taxa da entrega), em centavos: o que a tela mostra e o que
 * as partes do pagamento dividido têm de somar.
 *
 * @example formTotalCents({ type: 'DELIVERY', fee: '4,50', … }, lines) // 6490
 */
export function formTotalCents(
  values: Pick<OrderFormValues, 'type' | 'fee' | 'discount'>,
  lines: DraftLine[],
): number {
  return draftTotals(values, lines).totalCents;
}

/** As partes do Dividir (card 2) conferidas antes de enviar; null fora do Dividir. */
function splitProblem(
  values: OrderFormValues,
  lines: DraftLine[],
  methods: PaymentMethod[],
): string | null {
  if (values.paymentMethodId !== SPLIT) return null;
  // O balcão não tem "Troco para" (a API recusa): só a entrega confere o troco.
  const changeFor = values.type === 'DELIVERY' ? values.changeFor : '';
  const total = formTotalCents(values, lines);
  return firstSplitProblem(values.splitParts, total, methods, changeFor);
}

/** Linha da comanda no corpo da API: observação e adicionais só quando existem. */
/**
 * Valida o formulário e monta o pedido. O preço não vai: a API usa o do cadastro.
 * Bairro desconhecido vira `newZone` (a taxa digitada será o padrão dele); bairro
 * conhecido só envia `deliveryFee` quando a taxa digitada difere da padrão (vale só
 * para este pedido). `known` é o cliente achado pelo telefone ou nome (ou o do pedido
 * em edição); `methods` diz se a forma escolhida é o fiado.
 *
 * @example buildOrderRequest({ ...EMPTY_ORDER_FORM, paymentMethodId: '1' }, lines, [], null, methods)
 */
export function buildOrderRequest(
  values: OrderFormValues,
  lines: DraftLine[],
  zones: DeliveryZone[],
  known: Customer | null,
  methods: PaymentMethod[],
): BuildResult {
  if (lines.length === 0) return fail(NO_ITEMS_ERROR);
  if (values.type === 'IFOOD') return ifoodRequest(values, lines);
  const refused = discountProblem(values, lines);
  if (refused) return fail(refused);
  if (!values.paymentMethodId)
    return fail('Escolha a forma de pagamento (teclas 1 a 4)');
  const problem = splitProblem(values, lines, methods);
  if (problem) return fail(problem);
  const base = baseOrderInput(values, lines, methods);
  if (values.type === 'DELIVERY')
    return deliveryRequest(base, values, zones, known, methods);
  if (isFiadoChoice(values.paymentMethodId, methods))
    return fiadoCounterRequest(base, values, known);
  return counterRequest(base, values);
}

/**
 * iFood (2026-11-23): sem forma de pagamento no corpo (a API grava a do iFood), sem bairro e sem
 * cliente cadastrado; vão só o nome do cliente do app e o nº do pedido, quando digitados.
 *
 * @example ifoodRequest({ ...values, ifoodCode: '4821' }, lines).request.input.ifoodCode // '4821'
 */
function ifoodRequest(
  values: OrderFormValues,
  lines: DraftLine[],
): BuildResult {
  const counterName = values.counterName.trim();
  const ifoodCode = values.ifoodCode.trim();
  const input: OrderInput = {
    items: itemsRequestOf(lines, values.discount?.saved),
    type: 'IFOOD',
    ...(counterName && { counterName }),
    ...(ifoodCode && { ifoodCode }),
    ...orderDiscountFields(values.discount),
  };
  return {
    ok: true,
    request: { newZone: null, zoneId: null, customer: null, input },
  };
}

/** Fiado no balcão (2026-10-25): o cliente no lugar do nome; a API copia nome e telefone dele. */
function fiadoCounterRequest(
  base: OrderInput,
  values: OrderFormValues,
  known: Customer | null,
): BuildResult {
  const customer = buildCounterCustomerDraft(values, known);
  if (!customer.ok) return customer;
  const zoneId = known?.deliveryZoneId ?? null;
  return {
    ok: true,
    request: { newZone: null, zoneId, customer: customer.draft, input: base },
  };
}

/** Balcão: o nome digitado vai junto; a conta aberta exige o nome. */
function counterRequest(
  base: OrderInput,
  values: OrderFormValues,
): BuildResult {
  const counterName = values.counterName.trim();
  if (base.paymentMethodId === null && !counterName)
    return fail(
      '"A pagar" precisa do nome: digite o nome da pessoa no campo Nome',
    );
  const input = counterName ? { ...base, counterName } : base;
  return {
    ok: true,
    request: { newZone: null, zoneId: null, customer: null, input },
  };
}

/** "Troco para" digitado: '' sem troco, o valor da API, ou undefined se inválido. */
function typedChangeFor(typed: string): string | undefined {
  if (!typed.trim()) return '';
  return toApiMoney(typed) ?? undefined;
}
