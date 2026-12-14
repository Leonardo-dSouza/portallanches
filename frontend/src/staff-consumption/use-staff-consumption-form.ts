import { useState, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type {
  SavedStaffConsumption,
  StaffConsumption,
  StaffConsumptionInput,
} from '../api/staff-consumption-types';
import type { MenuItem } from '../cash/menu-lookup';
import { linesOfOrder, type DraftLine } from '../cash/order-lines';
import { shortfallNotice } from '../cash/stock-notice';
import { useOrderItems, type OrderItemsState } from '../cash/use-order-items';
import { printSafely } from '../print/print-decision';
import { staffConsumptionReceipt } from '../print/receipt-model';
import type { ReceiptPrinter } from '../print/receipt-printer';
import { useTicketSettings } from '../print/ticket-settings';
import { buildConsumptionRequest } from './consumption-request';

interface UseStaffConsumptionFormArgs {
  cash: CashApi;
  menu: MenuItem[];
  editing: StaffConsumption | null;
  onSaved(): void;
  /** O "Para quem": o foco volta para ele depois de salvar. */
  nameRef: RefObject<HTMLInputElement | null>;
  printer: ReceiptPrinter;
  /** "Imprimir ao salvar" deste PC, o mesmo do pedido. */
  autoPrint: boolean;
}

export interface StaffConsumptionFormState {
  consumerName: string;
  setConsumerName(value: string): void;
  items: OrderItemsState;
  /** Linhas como estavam salvas (edição); vazio no lançamento novo. */
  savedLines: DraftLine[];
  error: string | null;
  /** Aviso do último consumo salvo (tirou além do estoque do sistema) ou da impressão. */
  notice: string | null;
  saving: boolean;
  submit(): Promise<void>;
}

/** "Para quem" e os itens; na edição, começam com o que estava salvo. */
function useConsumptionDraft(
  menu: MenuItem[],
  editing: StaffConsumption | null,
) {
  const [consumerName, setConsumerName] = useState(editing?.consumerName ?? '');
  const [savedLines] = useState(() =>
    editing ? linesOfOrder(editing.items) : [],
  );
  const items = useOrderItems(menu, savedLines);
  return { consumerName, setConsumerName, savedLines, items };
}

type ConsumptionDraft = ReturnType<typeof useConsumptionDraft>;

/** Só o lançamento novo imprime sozinho; a edição usa o Reimprimir da lista. */
function usePrintNewConsumption(
  args: UseStaffConsumptionFormArgs,
): (saved: SavedStaffConsumption) => string | null {
  const ticket = useTicketSettings();
  return (saved) => {
    if (!args.autoPrint || !saved.live || args.editing) return null;
    return printSafely(
      args.printer,
      staffConsumptionReceipt(saved, ticket, args.menu),
    );
  };
}

/** Depois de salvar: limpa o formulário, volta ao "Para quem" e devolve o aviso a mostrar. */
function useResetAfterSave(
  args: UseStaffConsumptionFormArgs,
  draft: ConsumptionDraft,
): (saved: SavedStaffConsumption) => string | null {
  const printNew = usePrintNewConsumption(args);
  return (saved) => {
    draft.setConsumerName('');
    draft.items.reset([]);
    args.nameRef.current?.focus();
    args.onSaved();
    return (
      printNew(saved) ?? shortfallNotice(saved.stockShortfalls, 'Consumido')
    );
  };
}

/** Grava o consumo; a recusa da API vira o erro do formulário. */
function useConsumptionSave(
  args: UseStaffConsumptionFormArgs,
  draft: ConsumptionDraft,
) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const resetAfterSave = useResetAfterSave(args, draft);
  const persist = async (request: StaffConsumptionInput) => {
    setSaving(true);
    try {
      const id = args.editing?.id ?? null;
      const saved = await args.cash.saveStaffConsumption(id, request);
      setError(null);
      setNotice(resetAfterSave(saved));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  };
  return { error, setError, notice, saving, persist };
}

/**
 * O formulário do consumo interno (2026-10-23): "Para quem" e os itens com o teclado do pedido;
 * salva, avisa o estoque, imprime o novo (na noite em andamento) e volta ao "Para quem".
 *
 * @example const form = useStaffConsumptionForm({ cash, menu, editing: null, onSaved, nameRef, printer, autoPrint });
 */
export function useStaffConsumptionForm(
  args: UseStaffConsumptionFormArgs,
): StaffConsumptionFormState {
  const draft = useConsumptionDraft(args.menu, args.editing);
  const { persist, setError, ...status } = useConsumptionSave(args, draft);
  const submit = async () => {
    // O consumo interno exige o pão igual ao pedido (2026-11-08).
    const pendingChoice = draft.items.askPending();
    if (pendingChoice) return setError(pendingChoice);
    const built = buildConsumptionRequest(
      draft.consumerName,
      draft.items.lines,
    );
    if (!built.ok) return setError(built.error);
    await persist(built.request);
  };
  return { ...draft, ...status, submit };
}
