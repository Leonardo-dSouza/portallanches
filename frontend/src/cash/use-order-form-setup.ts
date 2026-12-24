import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useApi } from '../api/api-context';
import type { CashApi } from '../api/cash-api';
import { createStockApi, type StockApi } from '../api/stock-api';
import type { Order, SavedOrder } from '../api/types';
import {
  useChangedSinceOpen,
  useReportDraft,
} from '../cash-layout/cash-layout-context';
import { usePrinter } from '../print/printer-context';
import { useAutoPrint } from '../print/use-auto-print';
import type { MenuItem } from './menu-lookup';
import { useAddonPanel, type AddonPanelState } from './use-addon-panel';
import type { CashDay } from './use-cash-day';
import { useConfirmTwice, type ConfirmTwice } from './use-confirm-twice';
import { useOrderForm, type OrderFormState } from './use-order-form';
import { useIsPhone } from './use-phone-layout';
import {
  usePhoneOrderStep,
  type PhoneOrderStepControls,
} from './use-phone-order-step';

/** O que a comanda recebe da tela do Caixa (as props do OrderForm, menos o "Cancelar edição"). */
export interface OrderFormSetupInput {
  cash: CashApi;
  day: CashDay;
  editing: Order | null;
  /** Modo acrescentar item (card 8, 2026-11-08): comanda só com as linhas novas. */
  adding?: Order | null;
  onSaved(saved: SavedOrder): void;
  onReloadMenu?: () => Promise<MenuItem[] | null>;
  /** Ref para o card da OrderList: o celular rola até ele após salvar. */
  orderListRef?: RefObject<HTMLElement | null>;
  /** Fn que substitui `window.matchMedia` nos testes de celular (ver `useIsPhone`). */
  matchMediaFn?: (query: string) => MediaQueryList;
  /** O "Imprimir ao salvar" de fora: no layout novo há duas comandas montadas e o interruptor é um só. */
  printSwitch?: ReturnType<typeof useAutoPrint>;
}

/** Os campos que a comanda foca por tecla ou depois de escolher a forma de pagamento. */
export interface OrderFormRefs {
  quantity: RefObject<HTMLInputElement | null>;
  item: RefObject<HTMLInputElement | null>;
  customerName: RefObject<HTMLInputElement | null>;
  name: RefObject<HTMLInputElement | null>;
  change: RefObject<HTMLInputElement | null>;
  payment: RefObject<HTMLFieldSetElement | null>;
  fiadoName: RefObject<HTMLInputElement | null>;
}

export interface OrderFormSetup {
  form: OrderFormState;
  panel: AddonPanelState;
  clear: ConfirmTwice;
  stock: StockApi;
  isPhone: boolean;
  phoneStep: PhoneOrderStepControls;
  refs: OrderFormRefs;
  autoPrint: boolean;
  setAutoPrint(on: boolean): void;
}

interface ComandaWiring {
  input: OrderFormSetupInput;
  isPhone: boolean;
  refs: OrderFormRefs;
  phoneStep: PhoneOrderStepControls;
  autoPrint: boolean;
}

/** Os campos focáveis da comanda; no celular o Qtd nunca monta (os `focus()` não abrem o teclado). */
export function useOrderFormRefs(): OrderFormRefs {
  return {
    quantity: useRef<HTMLInputElement>(null),
    item: useRef<HTMLInputElement>(null),
    customerName: useRef<HTMLInputElement>(null),
    name: useRef<HTMLInputElement>(null),
    change: useRef<HTMLInputElement>(null),
    payment: useRef<HTMLFieldSetElement>(null),
    fiadoName: useRef<HTMLInputElement>(null),
  };
}

/** No celular (2026-11-05): após salvar vai para 'build' e rola até a lista de pedidos. */
function afterSave(wiring: ComandaWiring): (saved: SavedOrder) => void {
  const { input, isPhone, phoneStep } = wiring;
  return (saved) => {
    if (isPhone) {
      phoneStep.goToBuild();
      requestAnimationFrame(() => {
        input.orderListRef?.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
    input.onSaved(saved);
  };
}

function useComandaForm(wiring: ComandaWiring): OrderFormState {
  const { input, isPhone, refs } = wiring;
  // No celular (2026-11-05): `focus.entry` aponta para um ref que nunca monta, então os
  // `focus()` de blankForm e toggleType não abrem o teclado móvel.
  const nullRef = useRef<HTMLInputElement>(null);
  return useOrderForm({
    printer: usePrinter(),
    autoPrint: wiring.autoPrint,
    cash: input.cash,
    zones: input.day.zones,
    methods: input.day.paymentMethods,
    menu: input.day.menu,
    editing: input.editing,
    adding: input.adding,
    onSaved: afterSave(wiring),
    onReloadMenu: input.onReloadMenu,
    focus: {
      entry: isPhone ? nullRef : refs.quantity,
      customerName: refs.customerName,
    },
  });
}

/**
 * Tudo o que a comanda usa além do JSX: o estado do pedido, o painel de adicionais, o "Limpar
 * tudo" de dois toques, o passo do celular e os campos focáveis.
 *
 * @example const { form, refs, isPhone } = useOrderFormSetup(props);
 */
export function useOrderFormSetup(input: OrderFormSetupInput): OrderFormSetup {
  const api = useApi();
  const stock = useMemo(() => createStockApi(api), [api]);
  const isPhone = useIsPhone(input.matchMediaFn);
  const refs = useOrderFormRefs();
  const panel = useAddonPanel(refs.quantity);
  const ownSwitch = useAutoPrint();
  const [autoPrint, setAutoPrint] = input.printSwitch ?? ownSwitch;
  const phoneStep = usePhoneOrderStep(input.editing, input.adding);
  const form = useComandaForm({ input, isPhone, refs, phoneStep, autoPrint });
  const { values, items } = form;
  const changed = useChangedSinceOpen({ values, lines: items.lines });
  useReportDraft(changed || items.text !== '');
  const clear = useConfirmTwice(form.clearAll);
  // A comanda abre (e reabre na edição, que remonta pelo `key`) pronta para digitar: no Qtd.
  // No celular (2026-11-05): não foca automaticamente para não abrir o teclado virtual.
  useEffect(() => {
    if (!isPhone) refs.quantity.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setup = { form, panel, clear, stock, isPhone, phoneStep, refs };
  return { ...setup, autoPrint, setAutoPrint };
}
