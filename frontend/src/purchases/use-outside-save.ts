import { useState } from 'react';
import { errorMessage } from '../api/error-message';
import type { OutsideItemsResult } from '../api/purchase-types';
import {
  outsideDiscountToSend,
  type OutsideDiscounts,
  type OutsideMarks,
} from './outside-items';
import type { OutsideMarking } from './use-outside-toggle';
import { usePurchaseApi } from './use-purchase-api';

export interface OutsideSaveState {
  marking: OutsideMarking;
  /** Há marca mudada e ainda não salva. */
  dirty: boolean;
  saving: boolean;
  error: string | null;
  problem: string | null;
  /** A resposta da última gravação (o gasto da noite com o valor novo). */
  saved: OutsideItemsResult | null;
  save(): Promise<void>;
}

/** As marcas na tela: posições de fora, desconto da lanchonete e a resposta da última gravação. */
function useOutsideMarks() {
  // null = as marcas gravadas na nota (antes de mexer).
  const [current, setCurrent] = useState<OutsideMarks | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<OutsideItemsResult | null>(null);
  const change = (marks: OutsideMarks) => {
    setCurrent(marks);
    setDirty(true);
    setSaved(null);
  };
  return {
    positions: current?.positions ?? null,
    businessDiscount: current?.businessDiscount ?? null,
    itemDiscounts: current?.itemDiscounts ?? null,
    dirty,
    setDirty,
    saved,
    setSaved,
    change,
  };
}

interface OutsideSaveInput {
  marks: ReturnType<typeof useOutsideMarks>;
  positions: number[];
  send(positions: number[], discount?: string): Promise<OutsideItemsResult>;
  discounts: Omit<OutsideDiscounts, 'typed'>;
  request: {
    setSaving(saving: boolean): void;
    setError(error: string | null): void;
  };
  onSaved(): void;
}

/** Grava as marcas; a resposta traz o gasto da noite recalculado. */
async function saveOutsideMarks(input: OutsideSaveInput) {
  const { marks, positions, request } = input;
  request.setSaving(true);
  try {
    const typed = marks.businessDiscount;
    const discount = outsideDiscountToSend(positions, {
      ...input.discounts,
      typed,
    });
    marks.setSaved(await input.send(positions, discount));
    marks.setDirty(false);
    request.setError(null);
    input.onSaved();
  } catch (failure) {
    request.setError(errorMessage(failure));
  } finally {
    request.setSaving(false);
  }
}

/** Gravar as marcas desta nota: ocupado e erro da última tentativa. */
function useOutsideRequest(invoiceId: number) {
  const purchases = usePurchaseApi();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = (positions: number[], discount?: string) =>
    purchases.markOutsideItems(invoiceId, positions, discount);
  return { saving, error, request: { setSaving, setError }, send };
}

function markingOf(
  marks: ReturnType<typeof useOutsideMarks>,
  setProblem: (problem: string | null) => void,
): OutsideMarking {
  return {
    positions: marks.positions,
    itemDiscounts: marks.itemDiscounts,
    onChange: marks.change,
    onProblemChange: setProblem,
  };
}

/**
 * Marcar em Compras os itens de fora de uma nota já lançada (2026-10-25): as marcas ficam na tela
 * até "Salvar marcação", que grava e recalcula o gasto da noite no servidor.
 *
 * @example const outside = useOutsideSave(12, () => { invoice.reload(); list.reload(); });
 */
export function useOutsideSave(
  invoiceId: number,
  onSaved: () => void,
  invoice?: string,
  initial?: string,
): OutsideSaveState {
  const marks = useOutsideMarks();
  const [problem, setProblem] = useState<string | null>(null);
  const { saving, error, request, send } = useOutsideRequest(invoiceId);
  const discounts = { invoice, initial };
  const ctx = { marks, send, discounts, request, onSaved };
  const save = async () => {
    const { positions } = marks;
    if (!marks.dirty || positions === null || problem !== null) return;
    await saveOutsideMarks({ ...ctx, positions });
  };
  const marking = markingOf(marks, setProblem);
  const { dirty, saved } = marks;
  return { marking, dirty, saving, error, problem, saved, save };
}
