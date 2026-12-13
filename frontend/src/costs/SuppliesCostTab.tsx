import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useApi } from '../api/api-context';
import type { CostSheetView, CostSupply } from '../api/cost-types';
import { typedMoney } from '../api/money';
import { createPurchaseApi } from '../api/purchase-api';
import type { SupplyLastPricesMap } from '../api/purchase-types';
import { createSupplyApi } from '../api/supply-api';
import type { SupplySection } from '../api/types';
import { SearchField } from '../components/SearchField';
import {
  currentChoice,
  groupSuppliesBySection,
  isSupplyChanged,
  toBasePriceChange,
  type BasePriceChoice,
  type SupplyGroup,
} from './base-price-values';
import { SupplyCostPanel } from './SupplyCostPanel';
import { SectionRows } from './SupplyCostRow';
import type { CostDraft } from './use-cost-draft';

/** Propriedades da aba de Insumos da tela de custos. */
export interface SuppliesCostTabProps {
  view: CostSheetView;
  draft: CostDraft;
}

/** Filtros da lista: busca, seção do estoque e os dois atalhos (2026-12-02). */
export interface SuppliesFilter {
  query: string;
  /** Chave da seção ("1", "none" = sem seção) ou null = todas. */
  section: string | null;
  onlyAbove: boolean;
  onlyChanged: boolean;
}

const EMPTY_FILTER: SuppliesFilter = {
  query: '',
  section: null,
  onlyAbove: false,
  onlyChanged: false,
};

function sectionKey(id: number | null): string {
  return id === null ? 'none' : String(id);
}

function FilterChip(props: {
  pressed: boolean;
  label: string;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className={`toggle-key toggle-key-sm ${props.pressed ? 'toggle-key-brand' : ''}`}
      aria-pressed={props.pressed}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

function SuppliesToolbar(props: {
  filter: SuppliesFilter;
  groups: SupplyGroup[];
  hasChanges: boolean;
  onChange(next: SuppliesFilter): void;
}) {
  const { filter, groups, hasChanges, onChange } = props;
  const set = (patch: Partial<SuppliesFilter>) =>
    onChange({ ...filter, ...patch });
  return (
    <div className="supplies-cost-toolbar">
      <SearchField
        label="Buscar insumo"
        placeholder="Nome do insumo"
        value={filter.query}
        onChange={(query) => set({ query })}
      />
      <div className="supplies-cost-chips" role="group" aria-label="Seção">
        <FilterChip
          pressed={filter.section === null}
          label="Todas"
          onClick={() => set({ section: null })}
        />
        {groups.map((group) => (
          <FilterChip
            key={sectionKey(group.id)}
            pressed={filter.section === sectionKey(group.id)}
            label={group.name}
            onClick={() => set({ section: sectionKey(group.id) })}
          />
        ))}
      </div>
      <FilterChip
        pressed={filter.onlyAbove}
        label="Pagando mais que a base"
        onClick={() => set({ onlyAbove: !filter.onlyAbove })}
      />
      {(hasChanges || filter.onlyChanged) && (
        <FilterChip
          pressed={filter.onlyChanged}
          label="Só os mudados"
          onClick={() => set({ onlyChanged: !filter.onlyChanged })}
        />
      )}
    </div>
  );
}

function filterSupplies(
  supplies: CostSupply[],
  filter: SuppliesFilter,
  lastPrices: SupplyLastPricesMap,
  draft: CostDraft,
  view: CostSheetView,
): CostSupply[] {
  let list = supplies;
  if (filter.onlyChanged) {
    list = list.filter((s) => isSupplyChanged(s.id, draft, view));
  }
  if (filter.onlyAbove) list = list.filter((s) => lastPrices[s.id]?.above);
  const trimmed = filter.query.trim().toLowerCase();
  if (trimmed === '') return list;
  return list.filter((s) => s.name.toLowerCase().includes(trimmed));
}

function applyPriceChange(
  supply: CostSupply,
  typed: string,
  choice: BasePriceChoice,
  draft: CostDraft,
  setErrors: Dispatch<SetStateAction<Record<number, string>>>,
) {
  const result = toBasePriceChange(supply.id, typed, choice);
  if (result.ok) {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[supply.id];
      return next;
    });
    draft.setBasePrice(result.change);
  } else {
    setErrors((prev) => ({ ...prev, [supply.id]: result.problem }));
  }
}

function useSupplySections(api: ReturnType<typeof useApi>) {
  const [sections, setSections] = useState<SupplySection[]>([]);
  const [loaded, setLoaded] = useState(false);
  const supplyApi = useMemo(() => createSupplyApi(api), [api]);
  useEffect(() => {
    let active = true;
    supplyApi
      .listSections()
      .then((data) => active && (setSections(data), setLoaded(true)))
      .catch(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [supplyApi]);
  return { sections, loaded };
}

function useSupplyLastPrices(api: ReturnType<typeof useApi>) {
  const [lastPrices, setLastPrices] = useState<SupplyLastPricesMap>({});
  const purchaseApi = useMemo(() => createPurchaseApi(api), [api]);
  useEffect(() => {
    let active = true;
    purchaseApi
      .lastPrices()
      .then((data) => {
        if (active) setLastPrices(data);
      })
      .catch(() => {
        if (active) setLastPrices({});
      });
    return () => {
      active = false;
    };
  }, [purchaseApi]);
  return lastPrices;
}

function resolveTypedBasePrice(
  localValue: string | undefined,
  draftPrice: string | null | undefined,
  savedPrice: string | null,
): string {
  if (localValue !== undefined) return localValue;
  if (draftPrice) return typedMoney(draftPrice);
  if (savedPrice) return typedMoney(savedPrice);
  return '';
}

function handlePriceInput(
  supply: CostSupply,
  typed: string,
  choices: Record<number, BasePriceChoice>,
  draft: CostDraft,
  setLocalValues: Dispatch<SetStateAction<Record<number, string>>>,
  setErrors: Dispatch<SetStateAction<Record<number, string>>>,
) {
  setLocalValues((prev) => ({ ...prev, [supply.id]: typed }));
  const choice = choices[supply.id] ?? currentChoice(supply);
  applyPriceChange(supply, typed, choice, draft, setErrors);
}

function handlePackageSelect(
  supply: CostSupply,
  choice: BasePriceChoice,
  draft: CostDraft,
  localValue: string | undefined,
  setChoices: Dispatch<SetStateAction<Record<number, BasePriceChoice>>>,
  setErrors: Dispatch<SetStateAction<Record<number, string>>>,
) {
  setChoices((prev) => ({ ...prev, [supply.id]: choice }));
  const draftChange = draft.changes.basePrices.find(
    (b) => b.supplyId === supply.id,
  );
  const typed = resolveTypedBasePrice(
    localValue,
    draftChange?.basePrice,
    supply.basePrice,
  );
  applyPriceChange(supply, typed, choice, draft, setErrors);
}

interface SuppliesTableProps {
  groups: SupplyGroup[];
  view: CostSheetView;
  draft: CostDraft;
  lastPrices: SupplyLastPricesMap;
  onSelectSupply(supply: CostSupply): void;
}

function SuppliesTableHeader() {
  return (
    <thead>
      <tr>
        <th>Insumo</th>
        <th>Como você compra</th>
        <th>Custo de 1 unidade</th>
        <th>Última compra</th>
      </tr>
    </thead>
  );
}

function SuppliesTable(props: SuppliesTableProps) {
  if (props.groups.length === 0) {
    return <p className="page-message">Nenhum insumo com esse filtro.</p>;
  }
  return (
    <div className="card card-flush">
      <div className="table-scroll">
        <table className="table table-cards supplies-cost-table">
          <SuppliesTableHeader />
          <tbody>
            {props.groups.map((group) => (
              <SectionRows
                key={group.id ?? 'unassigned'}
                {...props}
                group={group}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function useSuppliesTabState() {
  const [filter, setFilter] = useState<SuppliesFilter>(EMPTY_FILTER);
  const [openSupplyId, setOpenSupplyId] = useState<number | null>(null);
  const [localValues, setLocalValues] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [choices, setChoices] = useState<Record<number, BasePriceChoice>>({});
  /** Ao fechar o painel, o digitado some: o que vale é o rascunho (só guarda valor válido). */
  const closePanel = () => {
    if (openSupplyId !== null) {
      const drop = <T,>(prev: Record<number, T>) => {
        const next = { ...prev };
        delete next[openSupplyId];
        return next;
      };
      setLocalValues(drop);
      setErrors(drop);
    }
    setOpenSupplyId(null);
  };
  return {
    filter,
    setFilter,
    openSupplyId,
    setOpenSupplyId,
    closePanel,
    localValues,
    setLocalValues,
    errors,
    setErrors,
    choices,
    setChoices,
  };
}

function useFilteredGroups(
  view: CostSheetView,
  draft: CostDraft,
  sections: SupplySection[],
  lastPrices: SupplyLastPricesMap,
  filter: SuppliesFilter,
) {
  const allGroups = useMemo(
    () => groupSuppliesBySection(view.snapshot.supplies, sections),
    [view, sections],
  );
  const groups = useMemo(() => {
    const supplies = filterSupplies(
      view.snapshot.supplies,
      filter,
      lastPrices,
      draft,
      view,
    );
    return groupSuppliesBySection(supplies, sections).filter(
      (g) => filter.section === null || sectionKey(g.id) === filter.section,
    );
  }, [view, draft, sections, lastPrices, filter]);
  return { allGroups, groups };
}

interface OpenSupplyPanelProps extends SuppliesCostTabProps {
  supply: CostSupply;
  s: ReturnType<typeof useSuppliesTabState>;
}

/** O painel do insumo aberto: o digitado e a embalagem escolhida ficam no estado da aba. */
function OpenSupplyPanel({ supply, view, draft, s }: OpenSupplyPanelProps) {
  return (
    <SupplyCostPanel
      supply={supply}
      view={view}
      draft={draft}
      localValue={s.localValues[supply.id]}
      error={s.errors[supply.id]}
      selectedChoice={s.choices[supply.id]}
      onPriceChange={(sp, t) =>
        handlePriceInput(sp, t, s.choices, draft, s.setLocalValues, s.setErrors)
      }
      onPackageChange={(sp, c) =>
        handlePackageSelect(
          sp,
          c,
          draft,
          s.localValues[sp.id],
          s.setChoices,
          s.setErrors,
        )
      }
      onClose={s.closePanel}
    />
  );
}

/**
 * Aba de Insumos da planilha de custos: lista só para ler, com filtros; clicar num insumo abre o
 * painel com a embalagem, o preço base, o histórico e os lanches que o usam (2026-12-02).
 *
 * @example <SuppliesCostTab view={view} draft={draft} />
 */
export function SuppliesCostTab({ view, draft }: SuppliesCostTabProps) {
  const api = useApi();
  const { sections, loaded } = useSupplySections(api);
  const lastPrices = useSupplyLastPrices(api);
  const s = useSuppliesTabState();
  const { allGroups, groups } = useFilteredGroups(
    view,
    draft,
    sections,
    lastPrices,
    s.filter,
  );
  const openSupply = view.snapshot.supplies.find(
    (sp) => sp.id === s.openSupplyId,
  );
  if (!loaded)
    return (
      <div className="skeleton">
        <div className="skeleton-line" />
      </div>
    );
  return (
    <div className="supplies-cost-tab">
      <p className="supplies-cost-why">
        O preço que você paga na compra vira o custo de cada unidade. Esse custo
        entra em todos os lanches que usam o insumo. Clique num insumo para
        mudar o preço ou ver o histórico.
      </p>
      <SuppliesToolbar
        filter={s.filter}
        groups={allGroups}
        hasChanges={draft.changeCount > 0}
        onChange={s.setFilter}
      />
      <SuppliesTable
        groups={groups}
        view={view}
        draft={draft}
        lastPrices={lastPrices}
        onSelectSupply={(sp) => s.setOpenSupplyId(sp.id)}
      />
      {openSupply && (
        <OpenSupplyPanel supply={openSupply} view={view} draft={draft} s={s} />
      )}
    </div>
  );
}
