import { useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { ApiError } from '../api/api-client';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type {
  Customer,
  DeliveryZone,
  Order,
  OrderType,
  PaymentMethod,
  SavedOrder,
  StockOutItem,
} from '../api/types';
import { menuForType, repricedLines, samePriceList } from './menu-price-list';
import {
  buildOrderRequest,
  EMPTY_ORDER_FORM,
  findZone,
  formTotalCents,
  formValuesOf,
  withOrderField,
  type OrderFormValues,
  type OrderRequest,
} from './order-form-values';
import {
  addressDiffersFromRecord,
  applyHomonymAnswer,
  recordAddressLabel,
  typedAddressLabel,
} from './homonym-address';
import {
  useHomonymQuestion,
  type HomonymQuestion,
} from './use-homonym-question';
import { customerOfOrder } from './customer-draft';
import type { MenuItem } from './menu-lookup';
import {
  useManagerRetry,
  type ManagerRetry,
} from '../manager/use-manager-retry';
import { linesOfOrder, type DraftLine } from './order-lines';
import { isFiadoChoice, missingPaymentMode } from './payment-choice';
import { prepaidByDefault } from './prepaid';
import { addOnProblem, withAddOnParts } from './order-form-split';
import { useSplitPayment, type SplitFormState } from './use-split-payment';
import { receiptAfterSave, printSafely } from '../print/print-decision';
import type { ReceiptPrinter } from '../print/receipt-printer';
import { useTicketSettings } from '../print/ticket-settings';
import { saveOrderRequest } from './save-order';
import { shortfallNotice } from './stock-notice';
import { snapStreet } from './street-key';
import { fillZoneFromStreet } from './street-zone';
import {
  useCustomerLookup,
  type ResolvedCustomer,
} from './use-customer-lookup';
import { useOrderItems, type OrderItemsState } from './use-order-items';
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

interface UseOrderFormArgs {
  cash: CashApi;
  zones: DeliveryZone[];
  /** Para saber se a forma escolhida é maquininha (que exige o meio). */
  methods: PaymentMethod[];
  menu: MenuItem[];
  editing: Order | null;
  /** Modo acrescentar item (card 8, 2026-11-08): junta linhas antigas no envio. */
  adding?: Order | null;
  onSaved(): void;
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
  /** Diálogo 409 `STOCK_OUT`: aberto só ao salvar um pedido ao vivo sem saldo. */
  stockOut: {
    items: StockOutItem[];
    retrySave(): Promise<void>;
    dismiss(): void;
  } | null;
  /** O pagamento dividido (card 2, 2026-11-08). */
  split: SplitFormState;
}

function stockOutItemsOf(failure: unknown): StockOutItem[] | null {
  if (!(failure instanceof ApiError)) return null;
  if (failure.status !== 409 || failure.code !== 'STOCK_OUT') return null;
  const items = (failure.details as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) && items.length > 0
    ? (items as StockOutItem[])
    : null;
}

export function useOrderForm(args: UseOrderFormArgs): OrderFormState {
  const { cash, zones, editing, adding, onSaved, focus } = args;
  const mode: 'new' | 'edit' | 'add' = adding
    ? 'add'
    : editing
      ? 'edit'
      : 'new';
  const targetOrder = adding ?? editing;
  const [values, setValues] = useState(() =>
    targetOrder ? formValuesOf(targetOrder, zones) : EMPTY_ORDER_FORM,
  );
  const [baseLines] = useState(() =>
    adding ? linesOfOrder(adding.items) : [],
  );
  const [savedLines] = useState(() =>
    editing ? linesOfOrder(editing.items) : [],
  );
  // O iFood (2026-11-23) tem o preço do app: o cardápio do formulário segue o tipo do pedido.
  const menu = useMemo(
    () => menuForType(args.menu, values.type),
    [args.menu, values.type],
  );
  const items = useOrderItems(menu, savedLines);
  /** Entre listas de preço (iFood ⇄ balcão/entrega), as linhas digitadas vão para o preço novo. */
  const repriceFor = (next: OrderType) => {
    if (samePriceList(values.type, next)) return;
    items.reset(repricedLines(items.lines, menuForType(args.menu, next)));
  };
  const [error, setError] = useState<string | null>(null);
  const retry = useManagerRetry(setError);
  const homonym = useHomonymQuestion();
  const [stockOutState, setStockOutState] = useState<{
    items: StockOutItem[];
    retrySave: () => Promise<void>;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Trava síncrona contra duplo envio antes do próximo render do React.
  const savingRef = useRef(false);
  const stopSaving = () => {
    savingRef.current = false;
    setSaving(false);
  };
  const ticket = useTicketSettings();
  const customer = useCustomerLookup(
    cash,
    zones,
    setValues,
    targetOrder && customerOfOrder(targetOrder),
  );

  const allLines = [...baseLines, ...items.lines];
  const split = useSplitPayment(
    setValues,
    adding ?? null,
    formTotalCents(values, allLines),
  );

  const setField = (field: keyof OrderFormValues, value: string) => {
    customer.typed(field, value);
    if (field === 'type') repriceFor(value as OrderType);
    setValues((current) => {
      const next = withOrderField(current, field, value, zones);
      if (field === 'paymentMethodId') {
        return {
          ...next,
          prepaid: prepaidByDefault(value, args.methods),
        };
      }
      return next;
    });
  };

  const setPrepaid = (on: boolean) =>
    setValues((current) => ({ ...current, prepaid: on }));

  const streets = useStreetSuggestions(
    cash,
    findZone(zones, values.neighborhood)?.id ?? null,
    values.type === 'DELIVERY',
  );
  const streetZones = useStreetZones(cash, values.type === 'DELIVERY');
  const snapTypedStreet = () =>
    setValues((current) => {
      const street = snapStreet(current.street, streets);
      return fillZoneFromStreet({ ...current, street }, streetZones, zones);
    });

  const reportingErrors = (search: () => Promise<void>) => async () => {
    try {
      await search();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  const lookupName = reportingErrors(() => customer.lookupName(values));

  const toggleType = () => {
    const next = values.type === 'COUNTER' ? 'DELIVERY' : 'COUNTER';
    repriceFor(next);
    // O Nome do cliente só existe depois de renderizar a entrega: grava o tipo antes de focar.
    flushSync(() =>
      setValues((current) => withOrderField(current, 'type', next, zones)),
    );
    (next === 'DELIVERY' ? focus.customerName : focus.entry).current?.focus();
  };

  const toggleDining = () => {
    if (values.type !== 'COUNTER') return;
    setValues((current) => ({
      ...current,
      diningOption: current.diningOption === 'TAKEAWAY' ? 'EAT_IN' : 'TAKEAWAY',
    }));
  };

  const fiado = isFiadoChoice(values.paymentMethodId, args.methods);
  const chooseFiado = () =>
    setValues((current) =>
      current.type === 'COUNTER' && !current.customerName.trim()
        ? { ...current, customerName: current.counterName }
        : current,
    );

  /** O fiado do balcão procura o cliente antes de gravar (Enter direto no Nome do cliente). */
  const customerToSave = async (): Promise<ResolvedCustomer | null> => {
    if (values.type !== 'COUNTER' || !fiado)
      return { known: customer.known, values };
    try {
      return await customer.resolve(values);
    } catch (failure) {
      setError(errorMessage(failure));
      return null;
    }
  };

  /** Comanda em branco: balcão, sem itens nem pagamento, foco no Qtd. */
  const blankForm = () => {
    setValues(EMPTY_ORDER_FORM);
    items.reset([]);
    customer.reset();
    setError(null);
    split.resetAddOn();
    focus.entry.current?.focus();
  };

  /** Pedido novo inteiro, ou a comanda ALTERADO da edição (ver `receiptAfterSave`); erro vira aviso. */
  const printAfterSave = (saved: SavedOrder) => {
    if (!args.autoPrint) return;
    const day = {
      paymentMethods: args.methods,
      zones,
      ticket,
      menu: args.menu,
    };
    const receipt = receiptAfterSave(saved, targetOrder, day, mode);
    const problem = receipt && printSafely(args.printer, receipt);
    if (problem) setNotice(problem);
  };

  /** + Item em pedido dividido: a forma do acréscimo entra nas partes (card 2); null = erro. */
  const withAddOn = (typed: OrderFormValues): OrderFormValues | null => {
    const target = adding ?? null;
    const problem = addOnProblem(
      target,
      split.addedCents,
      split.addOn,
      args.methods,
    );
    if (problem) {
      setError(problem);
      return null;
    }
    return withAddOnParts(typed, target, split.addedCents, split.addOn);
  };

  /** O pedido para gravar; o erro de validação vira o aviso do formulário (null). */
  const requestOf = (resolved: ResolvedCustomer): OrderRequest | null => {
    const formValues = withAddOn(resolved.values);
    if (!formValues) return null;
    const built = buildOrderRequest(
      formValues,
      allLines,
      zones,
      resolved.known,
      args.methods,
    );
    const problem = built.ok
      ? missingPaymentMode(formValues, args.methods)
      : built.error;
    if (problem) setError(problem);
    return built.ok && !problem ? built.request : null;
  };

  /**
   * S5-11 (2026-11-06): o cliente achado pelo nome pode ser um homônimo. Com outra rua, número
   * ou bairro, a janela pergunta antes de gravar, e o salvar segue com a resposta.
   */
  const asksHomonym = (resolved: ResolvedCustomer): boolean => {
    const { known } = resolved;
    if (values.type !== 'DELIVERY' || !customer.byName || !known) return false;
    if (!addressDiffersFromRecord(known, resolved.values, zones)) return false;
    const view = {
      name: known.name,
      recordAddress: recordAddressLabel(known, zones),
      typedAddress: typedAddressLabel(resolved.values),
    };
    // Solta a trava enquanto a janela do homônimo espera a resposta do caixa.
    stopSaving();
    homonym.ask(view, (answer) => {
      void saveResolved(applyHomonymAnswer(resolved, answer));
    });
    return true;
  };

  const saveResolved = async (resolved: ResolvedCustomer) => {
    savingRef.current = true;
    setSaving(true);
    try {
      const request = requestOf(resolved);
      if (request) await saveRequest(request);
    } finally {
      stopSaving();
    }
  };

  const submit = async () => {
    if (savingRef.current || saving) return;
    if (mode === 'add' && items.lines.length === 0) {
      setError('Digite o item a acrescentar');
      return;
    }
    // Artesanal sem o pão (2026-11-08): a pergunta reabre e nada é gravado.
    const pendingChoice = items.askPending();
    if (pendingChoice) return setError(pendingChoice);
    savingRef.current = true;
    setSaving(true);
    try {
      const resolved = await customerToSave();
      if (!resolved || !requestOf(resolved)) {
        stopSaving();
        return;
      }
      if (!asksHomonym(resolved)) await saveResolved(resolved);
    } catch (failure) {
      stopSaving();
      setError(errorMessage(failure));
    }
  };

  const saveRequest = async (request: OrderRequest) => {
    const persist = async (managerPassword?: string) => {
      try {
        const saved = await saveOrderRequest(
          cash,
          targetOrder?.id ?? null,
          request,
          managerPassword,
        );
        setStockOutState(null);
        // A venda sai mesmo além do saldo; o aviso fica até o próximo pedido salvo.
        setNotice(shortfallNotice(saved.stockShortfalls));
        // Próxima comanda do monte: tudo limpo (inclusive o pagamento, para não herdar o
        // da anterior sem perceber), balcão e foco no Qtd.
        blankForm();
        onSaved();
        printAfterSave(saved);
      } catch (failure) {
        const items = stockOutItemsOf(failure);
        if (!items) throw failure;
        setStockOutState({
          items,
          retrySave: async () => {
            try {
              await persist(managerPassword);
            } catch (retryFailure) {
              if (!stockOutItemsOf(retryFailure)) {
                setStockOutState(null);
                setError(errorMessage(retryFailure));
              }
            }
          },
        });
      }
    };
    // Fora da trava, baixar o valor ou trocar a forma pede a senha do admin (2026-10-15).
    await retry.run(
      persist,
      `Salvar o #${targetOrder?.dayNumber}: baixa o valor ou troca a forma de pagamento`,
    );
  };

  const typedZone = values.neighborhood.trim();
  const isNew =
    values.type === 'DELIVERY' && typedZone && !findZone(zones, typedZone);
  return {
    values,
    items,
    error,
    notice,
    saving,
    newZoneName: isNew ? typedZone : null,
    knownCustomer: customer.known !== null,
    knownCustomerId: customer.known?.id ?? null,
    fiado,
    chooseFiado,
    customerChoices: customer.candidates,
    chooseCustomer: customer.choose,
    streets,
    snapStreet: snapTypedStreet,
    setField,
    menu,
    toggleType,
    toggleDining,
    setDeliveryCode: (on) =>
      setValues((current) => ({ ...current, deliveryCode: on })),
    setPrepaid,
    lookupName,
    submit,
    clearAll: () => {
      setNotice(null);
      if (mode === 'add') {
        items.reset([]);
        setError(null);
        focus.entry.current?.focus();
        return;
      }
      blankForm();
    },
    mode,
    baseLines,
    savedLines,
    retry,
    homonym,
    stockOut: stockOutState
      ? {
          ...stockOutState,
          dismiss: () => setStockOutState(null),
        }
      : null,
    split,
  };
}
