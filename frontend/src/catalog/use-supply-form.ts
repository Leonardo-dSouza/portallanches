import { useState, type Dispatch, type SetStateAction } from 'react';
import type { SupplyApi } from '../api/supply-api';
import type { Supply } from '../api/types';
import {
  buildSupplyInput,
  EMPTY_PACKAGE,
  EMPTY_SUPPLY_FORM,
  supplyFormValuesOf,
  type PackageRowValues,
  type SupplyFormValues,
} from './supply-form-values';
import { replaceRowField, withoutRow } from './row-list';
import { useRowAction, type RowContext } from './use-row-action';

/** Interruptor do formulário (marcado/desmarcado). */
export type SupplySwitch = 'deductOnSale';
type SupplyField = Exclude<keyof SupplyFormValues, 'packages' | SupplySwitch>;

export interface SupplyFormState {
  values: SupplyFormValues;
  busy: boolean;
  setField(field: SupplyField, value: string): void;
  setSwitch(field: SupplySwitch, value: boolean): void;
  setPackage(index: number, field: keyof PackageRowValues, value: string): void;
  addPackage(): void;
  removePackage(index: number): void;
  submit(): Promise<void>;
}

interface UseSupplyFormArgs {
  supplies: SupplyApi;
  /** Insumo em edição; null = cadastro de um novo. */
  editing: Supply | null;
  context: RowContext;
  /** Depois de gravar: sai da edição (o formulário volta para "novo"). */
  onDone(): void;
}

type SupplyEditors = Omit<SupplyFormState, 'values' | 'busy' | 'submit'>;

/** Os campos, o interruptor e as embalagens do insumo (mudar, acrescentar e tirar linhas). */
function supplyEditors(
  setValues: Dispatch<SetStateAction<SupplyFormValues>>,
): SupplyEditors {
  const updatePackages = (
    change: (rows: PackageRowValues[]) => PackageRowValues[],
  ) =>
    setValues((current) => ({
      ...current,
      packages: change(current.packages),
    }));
  return {
    setField: (field, value) =>
      setValues((current) => ({ ...current, [field]: value })),
    setSwitch: (field, value) =>
      setValues((current) => ({ ...current, [field]: value })),
    setPackage: (index, field, value) =>
      updatePackages((rows) => replaceRowField(rows, index, field, value)),
    addPackage: () => updatePackages((rows) => [...rows, EMPTY_PACKAGE]),
    removePackage: (index) => updatePackages((rows) => withoutRow(rows, index)),
  };
}

/** O insumo no formato de gravação; na edição, mantém o ativo e o vínculo com o item vendido. */
function supplyInputOf(values: SupplyFormValues, editing: Supply | null) {
  return buildSupplyInput(
    values,
    editing?.active ?? true,
    editing?.saleProduct != null,
  );
}

/**
 * Estado do formulário de insumo (novo ou edição) com a lista de embalagens.
 *
 * @example const form = useSupplyForm({ supplies, editing: null, context, onDone });
 */
export function useSupplyForm(args: UseSupplyFormArgs): SupplyFormState {
  const { supplies, editing, context, onDone } = args;
  const [values, setValues] = useState(() =>
    editing ? supplyFormValuesOf(editing) : EMPTY_SUPPLY_FORM,
  );
  const { busy, run } = useRowAction(context);
  const submit = async () => {
    const built = supplyInputOf(values, editing);
    if (!built.ok) return context.onError(built.error);
    const saved = await run(() =>
      supplies.saveSupply(editing?.id ?? null, built.value),
    );
    if (!saved) return;
    setValues(EMPTY_SUPPLY_FORM);
    onDone();
  };
  return {
    values,
    busy,
    ...supplyEditors(setValues),
    submit,
  };
}
