import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { ApiError } from '../api/api-client';
import type { CostApi } from '../api/cost-api';
import type {
  BasePriceChange,
  ComponentsChange,
  CostChanges,
  CostPreview,
  CostSheetView,
  ProductCostView,
  SupplyRecipe,
} from '../api/cost-types';
import { errorMessage } from '../api/error-message';
import {
  countChanges,
  createEmptyCostChanges,
  removeRecipeChange,
  setBasePriceChange,
  setComponentsChange,
  setRecipeChange,
} from './cost-draft';

/** Contrato do rascunho de custos manipulado pelas abas e pela barra de ação. */
export interface CostDraft {
  sheet: CostSheetView | null;
  changes: CostChanges;
  preview: CostPreview | null;
  changeCount: number;
  setBasePrice(change: BasePriceChange): void;
  setRecipe(recipe: SupplyRecipe): void;
  removeRecipe(supplyId: number): void;
  setComponents(change: ComponentsChange): void;
  /**
   * Lucro de um preço de teste com o rascunho atual, sem pôr o preço no rascunho: a tela de Custos
   * só calcula, o preço do cardápio muda em Cadastros (2026-11-18). null se o lanche não voltar.
   */
  simulateSalePrice(
    productId: number,
    salePrice: string,
  ): Promise<ProductCostView | null>;
  discard(): void;
  save(): Promise<void>;
  saving: boolean;
  conflict: boolean;
  error: string | null;
  reload(): Promise<void>;
}

type SetError = (message: string | null) => void;

/** A planilha do servidor, lida ao abrir; a resposta de uma API trocada no meio não chega. */
function useSheetLoad(costApi: CostApi, setError: SetError) {
  const [sheet, setSheet] = useState<CostSheetView | null>(null);
  useEffect(() => {
    let active = true;
    costApi
      .sheet()
      .then((data) => active && setSheet(data))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [costApi, setError]);
  return [sheet, setSheet] as const;
}

interface PreviewSink {
  seq: RefObject<number>;
  setPreview(preview: CostPreview): void;
  setError: SetError;
}

/** Pede a prévia e só entrega se este ainda for o pedido mais recente. */
async function deliverLatestPreview(
  costApi: CostApi,
  changes: CostChanges,
  sink: PreviewSink,
) {
  const seq = ++sink.seq.current;
  try {
    const result = await costApi.preview(changes);
    if (seq === sink.seq.current) sink.setPreview(result);
  } catch (err) {
    if (seq === sink.seq.current) sink.setError(errorMessage(err));
  }
}

/**
 * Prévia 300 ms depois da última mudança. O `dropPreview` invalida a prévia em voo: a resposta
 * que chegar depois do Descartar é de um rascunho que não existe mais.
 */
function useDebouncedPreview(
  costApi: CostApi,
  changes: CostChanges,
  setError: SetError,
) {
  const [preview, setPreview] = useState<CostPreview | null>(null);
  const previewSeq = useRef(0);
  useEffect(() => {
    if (countChanges(changes) === 0) return;
    const sink = { seq: previewSeq, setPreview, setError };
    const timer = setTimeout(
      () => void deliverLatestPreview(costApi, changes, sink),
      300,
    );
    return () => clearTimeout(timer);
  }, [changes, costApi, setError]);
  const dropPreview = useCallback(() => {
    previewSeq.current += 1;
    setPreview(null);
  }, []);
  return { preview, dropPreview };
}

function useDraftStatus() {
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    view: { saving, conflict, error },
    setSaving,
    setConflict,
    setError,
  };
}

type DraftStatus = ReturnType<typeof useDraftStatus>;
type ChangesSetter = Dispatch<SetStateAction<CostChanges>>;

/** Estado do rascunho: as mudanças, a planilha lida, a prévia e o status do salvar. */
function useDraftCore(costApi: CostApi) {
  const [changes, setChanges] = useState<CostChanges>(createEmptyCostChanges);
  const status = useDraftStatus();
  const [sheet, setSheet] = useSheetLoad(costApi, status.setError);
  const draftPreview = useDebouncedPreview(costApi, changes, status.setError);
  return { changes, setChanges, status, sheet, setSheet, ...draftPreview };
}

type DraftCore = ReturnType<typeof useDraftCore>;

interface SaveDraftInput {
  costApi: CostApi;
  sheet: CostSheetView | null;
  changes: CostChanges;
  discard(): void;
  setSheet(sheet: CostSheetView): void;
  status: Pick<DraftStatus, 'setSaving' | 'setConflict' | 'setError'>;
}

/** Grava o rascunho sobre a versão lida; outro salvamento no meio (409) vira o aviso de conflito. */
async function saveDraft(input: SaveDraftInput) {
  const { costApi, sheet, changes, status } = input;
  if (!sheet || countChanges(changes) === 0) return;
  status.setSaving(true);
  status.setError(null);
  try {
    await costApi.apply(changes, sheet.snapshot.lastChangeSetId);
    input.discard();
    input.setSheet(await costApi.sheet());
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) status.setConflict(true);
    else status.setError(errorMessage(err));
  } finally {
    status.setSaving(false);
  }
}

function useDraftSave(costApi: CostApi, core: DraftCore, discard: () => void) {
  const { sheet, changes, setSheet } = core;
  const { setSaving, setConflict, setError } = core.status;
  return useCallback(() => {
    const status = { setSaving, setConflict, setError };
    return saveDraft({ costApi, sheet, changes, discard, setSheet, status });
  }, [
    costApi,
    sheet,
    changes,
    discard,
    setSheet,
    setSaving,
    setConflict,
    setError,
  ]);
}

/** As mudanças do rascunho, uma por tipo (preço base, ficha, componentes). */
function changeSetters(setChanges: ChangesSetter) {
  return {
    setBasePrice: (c: BasePriceChange) =>
      setChanges((prev) => setBasePriceChange(prev, c)),
    setRecipe: (r: SupplyRecipe) =>
      setChanges((prev) => setRecipeChange(prev, r)),
    removeRecipe: (id: number) =>
      setChanges((prev) => removeRecipeChange(prev, id)),
    setComponents: (c: ComponentsChange) =>
      setChanges((prev) => setComponentsChange(prev, c)),
  };
}

/** Descartar e recarregar: o rascunho volta vazio e a planilha é lida de novo. */
function useDraftReset(costApi: CostApi, core: DraftCore) {
  const { setChanges, setSheet, dropPreview } = core;
  const { setConflict, setError } = core.status;
  const discard = useCallback(() => {
    dropPreview();
    setChanges(createEmptyCostChanges());
    setConflict(false);
    setError(null);
  }, [dropPreview, setChanges, setConflict, setError]);
  const reload = useCallback(async () => {
    discard();
    try {
      setSheet(await costApi.sheet());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [costApi, discard, setSheet, setError]);
  return { discard, reload };
}

/** O lucro de um preço de teste com o rascunho atual; muda só quando o rascunho muda. */
function useSalePriceSimulation(costApi: CostApi, changes: CostChanges) {
  return useCallback(
    async (productId: number, salePrice: string) => {
      const salePrices = [{ productId, salePrice }];
      const result = await costApi.preview({ ...changes, salePrices });
      return result.products.find((p) => p.id === productId) ?? null;
    },
    [changes, costApi],
  );
}

/**
 * Hook do rascunho da planilha de custos: prévia com debounce de 300 ms, controle de concorrência e salvamento.
 *
 * @example const draft = useCostDraft(costApi);
 */
export function useCostDraft(costApi: CostApi): CostDraft {
  const core = useDraftCore(costApi);
  const { changes, setChanges } = core;
  const reset = useDraftReset(costApi, core);
  const save = useDraftSave(costApi, core, reset.discard);
  return {
    sheet: core.sheet,
    changes,
    preview: core.preview,
    changeCount: countChanges(changes),
    ...changeSetters(setChanges),
    simulateSalePrice: useSalePriceSimulation(costApi, changes),
    ...reset,
    save,
    ...core.status.view,
  };
}
