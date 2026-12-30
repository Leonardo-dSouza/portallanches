import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import type {
  Customer,
  DeliveryZone,
  Order,
  OrderType,
  PaymentMethod,
  SavedOrder,
} from '../api/types';
import {
  useManagerRetry,
  type ManagerRetry,
} from '../manager/use-manager-retry';
import type { ReceiptPrinter } from '../print/receipt-printer';
import { useTicketSettings } from '../print/ticket-settings';
import { customerOfOrder } from './customer-draft';
import { menuForType } from './menu-price-list';
import type { MenuItem } from './menu-lookup';
import {
  fieldActionsOf,
  orderPanelsOf,
  orderViewOf,
} from './order-form-fields';
import {
  clearAll,
  submitOrder,
  type OrderFormContext,
  type SavingLock,
} from './order-form-submit';
import {
  EMPTY_ORDER_FORM,
  findZone,
  formTotalCents,
  formValuesOf,
  type OrderFormValues,
} from './order-form-values';
import { withFreePayment, type DraftTotals } from './order-discount-totals';
import { linesOfOrder, type DraftLine } from './order-lines';
import { isFiadoChoice } from './payment-choice';
import { snapStreet } from './street-key';
import { fillZoneFromStreet } from './street-zone';
import {
  useDiscountWindow,
  type DiscountWindow,
} from './discount/use-discount-window';
import { useCustomerLookup } from './use-customer-lookup';
import {
  useHomonymQuestion,
  type HomonymQuestion,
} from './use-homonym-question';
import { useOrderItems, type OrderItemsState } from './use-order-items';
import {
  useOrderStockOut,
  type OrderStockOut,
  type OrderStockOutState,
} from './use-order-stock-out';
import { useSplitPayment, type SplitFormState } from './use-split-payment';
import { useStreetSuggestions } from './use-street-suggestions';
import { useStreetZones } from './use-street-zones';

/**
 * Campos que recebem o foco: o começo do item (balcão e após salvar) e o Nome do cliente
 * (entrega; era o Telefone até 2026-11-21).
 */
export interface OrderFocusRefs {
  entry: RefObject<HTMLInputElement | null>;
  customerName: RefObject<HTMLInputElement | null>;
}

export interface UseOrderFormArgs {
  cash: CashApi;
  zones: DeliveryZone[];
  /** Para saber se a forma escolhida é maquininha (que exige o meio). */
  methods: PaymentMethod[];
  menu: MenuItem[];
  editing: Order | null;
  /** Modo acrescentar item (card 8, 2026-11-08): junta linhas antigas no envio. */
  adding?: Order | null;
  onSaved(saved: SavedOrder): void;
  onReloadMenu?: () => Promise<MenuItem[] | null>;
  focus: OrderFocusRefs;
  printer: ReceiptPrinter;
  /** "Imprimir a comanda ao salvar" deste PC (ver `useAutoPrint`). */
  autoPrint: boolean;
}

export interface OrderFormState {
  values: OrderFormValues;
  items: OrderItemsState;
  error: string | null;
  /** Aviso do último pedido salvo (vendeu além do estoque do sistema). */
  notice: string | null;
  saving: boolean;
  newZoneName: string | null;
  /** Entrega com cliente já cadastrado (true) ou a cadastrar ao salvar (false). */
  knownCustomer: boolean;
  /** Id do cliente achado (o "Já deve" do fiado); null = cliente novo ou nenhum. */
  knownCustomerId: number | null;
  /** A forma escolhida é o fiado (2026-10-25): a comanda pede o cliente e o "Pagar em". */
  fiado: boolean;
  /** Escolheu a tecla Fiado no balcão: o nome já digitado vira o nome do cliente. */
  chooseFiado(): void;
  /** Homônimos achados pelo nome (sem telefone) para o caixa escolher. */
  customerChoices: Customer[];
  chooseCustomer(customer: Customer): void;
  /** Ruas já cadastradas no bairro digitado (ou em todos, sem bairro). */
  streets: string[];
  /**
   * Ao sair do campo Rua: adota a grafia de uma rua já cadastrada, se for a mesma, e com o
   * Bairro vazio preenche o bairro dessa rua (e a taxa).
   */
  snapStreet(): void;
  setField<K extends keyof OrderFormValues>(field: K, value: string): void;
  /** F2: troca Balcão/Entrega e leva o foco ao primeiro campo do tipo novo. */
  toggleType(): void;
  /** F3: troca VIAGEM / COMER no balcão. */
  toggleDining(): void;
  /** Liga ou desliga o código de entrega deste pedido (o bairro só dá o padrão). */
  setDeliveryCode(on: boolean): void;
  /** Alterna ou define se a entrega já foi paga (PAGO). */
  setPrepaid(on: boolean): void;
  /** Ao sair do campo Nome: procura o cliente pelo nome. */
  lookupName(): Promise<void>;
  submit(): Promise<void>;
  /** Limpar tudo (2026-10-15): a comanda volta ao começo, como depois de salvar. */
  clearAll(): void;
  /** Modo da comanda: novo pedido, edição ou acrescentar item (2026-11-08). */
  mode: 'new' | 'edit' | 'add';
  /** Cardápio com o preço do tipo do pedido (o iFood tem o dele, 2026-11-23). */
  menu: MenuItem[];
  /** Linhas antigas do pedido em modo acréscimo (só leitura). */
  baseLines: DraftLine[];
  /** Linhas do pedido como estava salvo (edição); vazio no pedido novo. */
  savedLines: DraftLine[];
  /** A janela da senha do admin, quando a edição baixa o valor ou troca a forma. */
  retry: ManagerRetry;
  /** A janela "mudou de endereço ou é outra pessoa?" do cliente achado pelo nome (S5-11). */
  homonym: HomonymQuestion;
  /** Diálogo "Sem estoque no sistema": ao lançar um item ou ao salvar com 409 `STOCK_OUT`. */
  stockOut: OrderStockOutState | null;
  /** O pagamento dividido (card 2, 2026-11-08). */
  split: SplitFormState;
  /** Itens, desconto, taxa e total de agora (card 23, 2026-12-30). */
  totals: DraftTotals;
  /** Tudo de brinde (R$ 0,00): a tela esconde o pagamento e o pedido vai em Dinheiro. */
  free: boolean;
  /** A janela de desconto. */
  discountWindow: DiscountWindow;
}

function modeOf(
  editing: Order | null,
  adding: Order | null | undefined,
): OrderFormState['mode'] {
  if (adding) return 'add';
  return editing ? 'edit' : 'new';
}

type OrderTarget = Pick<
  OrderFormContext,
  'mode' | 'targetOrder' | 'baseLines' | 'savedLines'
>;

/** Pedido novo, edição ou acréscimo, e as linhas que o pedido já tinha. */
function useOrderTarget(
  editing: Order | null,
  adding: Order | null | undefined,
): OrderTarget {
  const [baseLines] = useState(() =>
    adding ? linesOfOrder(adding.items) : [],
  );
  const [savedLines] = useState(() =>
    editing ? linesOfOrder(editing.items) : [],
  );
  const targetOrder = adding ?? editing;
  return { mode: modeOf(editing, adding), targetOrder, baseLines, savedLines };
}

/** O iFood (2026-11-23) tem o preço do app: o cardápio do formulário segue o tipo do pedido. */
function usePricedMenu(menu: MenuItem[], orderType: OrderType): MenuItem[] {
  return useMemo(() => menuForType(menu, orderType), [menu, orderType]);
}

/** O cardápio do tipo do pedido, as linhas digitadas e o diálogo do estoque. */
function useComanda(
  args: UseOrderFormArgs,
  orderType: OrderType,
  savedLines: DraftLine[],
  setError: (message: string | null) => void,
): { menu: MenuItem[]; items: OrderItemsState; stockOut: OrderStockOut } {
  const menu = usePricedMenu(args.menu, orderType);
  const itemsRef = useRef<OrderItemsState | null>(null);
  const stockOut = useOrderStockOut({
    cash: args.cash,
    onReloadMenu: args.onReloadMenu,
    orderType,
    savedLines,
    itemsRef,
    focusEntry: args.focus.entry,
    onError: setError,
  });
  const items = useOrderItems(menu, savedLines, stockOut.openAdd);
  useEffect(() => {
    itemsRef.current = items;
  });
  return { menu, items, stockOut };
}

function useSavingLock(): SavingLock {
  const [saving, setSaving] = useState(false);
  // Trava síncrona contra duplo envio antes do próximo render do React.
  const savingRef = useRef(false);
  const set = (on: boolean) => {
    savingRef.current = on;
    setSaving(on);
  };
  return {
    saving,
    isLocked: () => savingRef.current || saving,
    lock: () => set(true),
    release: () => set(false),
  };
}

/** A trava do Salvar, a senha do admin, o homônimo e a via da comanda. */
function useOrderSupport(
  setError: (message: string | null) => void,
): Pick<OrderFormContext, 'lock' | 'retry' | 'homonym' | 'ticket'> {
  const lock = useSavingLock();
  const retry = useManagerRetry(setError);
  const homonym = useHomonymQuestion();
  const ticket = useTicketSettings();
  return { lock, retry, homonym, ticket };
}

function useOrderMessages(): Pick<
  OrderFormContext,
  'error' | 'setError' | 'notice' | 'setNotice'
> {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return { error, setError, notice, setNotice };
}

function useOrderFormContext(args: UseOrderFormArgs): OrderFormContext {
  const target = useOrderTarget(args.editing, args.adding);
  const { targetOrder } = target;
  const [typedValues, setValues] = useState(() =>
    targetOrder ? formValuesOf(targetOrder, args.zones) : EMPTY_ORDER_FORM,
  );
  const messages = useOrderMessages();
  const comanda = useComanda(
    args,
    typedValues.type,
    target.savedLines,
    messages.setError,
  );
  const support = useOrderSupport(messages.setError);
  const known = targetOrder && customerOfOrder(targetOrder);
  const customer = useCustomerLookup(args.cash, args.zones, setValues, known);
  const allLines = [...target.baseLines, ...comanda.items.lines];
  const values = withFreePayment(typedValues, allLines, args.methods);
  const total = formTotalCents(values, allLines);
  const split = useSplitPayment(setValues, args.adding ?? null, total);
  const fiado = isFiadoChoice(values.paymentMethodId, args.methods);
  const state = { values, setValues, customer, split, allLines, fiado };
  return { args, ...target, ...messages, ...comanda, ...support, ...state };
}

/** Ruas sugeridas e o "sair da Rua" que adota a grafia cadastrada e o bairro dela. */
function useStreetFields(
  ctx: OrderFormContext,
): Pick<OrderFormState, 'streets' | 'snapStreet'> {
  const { cash, zones } = ctx.args;
  const isDelivery = ctx.values.type === 'DELIVERY';
  const zoneId = findZone(zones, ctx.values.neighborhood)?.id ?? null;
  const streets = useStreetSuggestions(cash, zoneId, isDelivery);
  const streetZones = useStreetZones(cash, isDelivery);
  const snapTypedStreet = () =>
    ctx.setValues((current) => {
      const street = snapStreet(current.street, streets);
      return fillZoneFromStreet({ ...current, street }, streetZones, zones);
    });
  return { streets, snapStreet: snapTypedStreet };
}

/**
 * A comanda do Caixa: os valores, as linhas, o cliente e o salvar (novo, edição e acréscimo).
 *
 * @example const form = useOrderForm({ cash, zones, methods, menu, editing: null, onSaved, focus, printer, autoPrint });
 */
export function useOrderForm(args: UseOrderFormArgs): OrderFormState {
  const ctx = useOrderFormContext(args);
  const streets = useStreetFields(ctx);
  const discountWindow = useDiscountWindow(ctx);
  return {
    ...orderViewOf(ctx),
    ...orderPanelsOf(ctx),
    ...fieldActionsOf(ctx),
    ...streets,
    discountWindow,
    submit: () => submitOrder(ctx),
    clearAll: () => clearAll(ctx),
  };
}
