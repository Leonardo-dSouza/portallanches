import { useEffect, useRef, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import type { StaffConsumption } from '../api/staff-consumption-types';
import { useAddonPanel, type AddonPanelState } from '../cash/use-addon-panel';
import type { CashDay } from '../cash/use-cash-day';
import { useIsPhone } from '../cash/use-phone-layout';
import {
  useChangedSinceOpen,
  useReportDraft,
} from '../cash-layout/cash-layout-context';
import { usePrinter } from '../print/printer-context';
import { useAutoPrint } from '../print/use-auto-print';
import {
  useStaffConsumptionForm,
  type StaffConsumptionFormState,
} from './use-staff-consumption-form';

/** O que o formulário recebe da aba Consumo (as props, menos o "Cancelar edição"). */
export interface ConsumptionFormInput {
  cash: CashApi;
  day: CashDay;
  editing: StaffConsumption | null;
  onSaved(): void;
}

/** Os campos que o teclado do consumo foca: "Para quem", Qtd e Item. */
export interface ConsumptionFormRefs {
  name: RefObject<HTMLInputElement | null>;
  quantity: RefObject<HTMLInputElement | null>;
  item: RefObject<HTMLInputElement | null>;
}

export interface ConsumptionFormSetup {
  form: StaffConsumptionFormState;
  panel: AddonPanelState;
  refs: ConsumptionFormRefs;
  autoPrint: boolean;
  setAutoPrint(on: boolean): void;
}

/** Abre no "Para quem", menos no celular (o teclado virtual não abre sozinho na aba). */
function useNameFocus(isPhone: boolean): ConsumptionFormRefs {
  const nameRef = useRef<HTMLInputElement>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // No celular (2026-11-05): não foca automaticamente para o teclado virtual não abrir sozinho na abertura da aba.
    if (!isPhone) nameRef.current?.focus();
  }, [isPhone]);
  return { name: nameRef, quantity: quantityRef, item: itemRef };
}

/**
 * O formulário do consumo interno ligado à aba: os campos, o painel de adicionais, o "Imprimir
 * ao salvar" deste PC e o estado de `useStaffConsumptionForm`.
 *
 * @example const { form, refs } = useConsumptionFormSetup({ cash, day, editing: null, onSaved });
 */
export function useConsumptionFormSetup(
  input: ConsumptionFormInput,
): ConsumptionFormSetup {
  const isPhone = useIsPhone();
  const refs = useNameFocus(isPhone);
  const panel = useAddonPanel(refs.quantity);
  const [autoPrint, setAutoPrint] = useAutoPrint();
  const form = useStaffConsumptionForm({
    cash: input.cash,
    menu: input.day.menu,
    editing: input.editing,
    onSaved: input.onSaved,
    // No celular (2026-11-05): passa ref nula para não focar automaticamente após salvar o consumo.
    nameRef: isPhone ? { current: null } : refs.name,
    printer: usePrinter(),
    autoPrint,
  });
  const { consumerName, items } = form;
  const changed = useChangedSinceOpen({ consumerName, lines: items.lines });
  useReportDraft(changed || items.text !== '');
  return { form, panel, refs, autoPrint, setAutoPrint };
}
