import type { CostSheetView, CostSupply } from '../api/cost-types';
import { Dialog } from '../components/Dialog';
import {
  formatUnitPrice,
  isProducedSupply,
  unitCostFormula,
} from './base-price-values';
import { CostHistorySections } from './CostHistorySections';
import { usageNamesOf } from './supply-cost-values';
import {
  SupplyPriceEditor,
  type SupplyPriceEditorProps,
} from './SupplyPriceEditor';

function UnitCostLine({ supply }: { supply: CostSupply }) {
  if (!supply.unitCost) return <p className="hint">Sem custo ainda.</p>;
  const formula = unitCostFormula(supply.basePrice, supply.baseQuantity);
  return (
    <p className="supply-panel-cost">
      {'= '}
      <strong>{formatUnitPrice(supply.unitCost)}</strong>
      {` por ${supply.countUnit}`}
      {formula && <span className="supply-formula">({formula})</span>}
    </p>
  );
}

function UsageList({ names }: { names: string[] }) {
  if (names.length === 0) {
    return <p className="hint">Não entra em nenhum lanche.</p>;
  }
  return (
    <ul className="supply-panel-usage">
      {names.map((name) => (
        <li key={name}>{name}</li>
      ))}
    </ul>
  );
}

/** Propriedades do painel de um insumo em Custos → Insumos. */
export interface SupplyCostPanelProps extends Omit<
  SupplyPriceEditorProps,
  'supply'
> {
  supply: CostSupply;
  view: CostSheetView;
  onClose(): void;
}

/**
 * Painel do insumo (2026-12-02): a lista de Insumos é só para ler; aqui se troca a embalagem e o
 * preço base (vai para o rascunho, que se salva na barra de cima, com a revisão do impacto), e se
 * vê o histórico e os lanches que levam o insumo.
 *
 * @example <SupplyCostPanel supply={acem} view={view} draft={draft} {...editState} onClose={close} />
 */
export function SupplyCostPanel(props: SupplyCostPanelProps) {
  const { supply, view, draft, onClose } = props;
  const produced = isProducedSupply(supply.id, view, draft);
  const changed = draft.changes.basePrices.some(
    (b) => b.supplyId === supply.id,
  );
  return (
    <Dialog title={supply.name} onClose={onClose} wide>
      <div className="cost-section">
        <h3>Como você compra</h3>
        {produced ? (
          <p className="text-muted">o custo vem da ficha em Produção</p>
        ) : (
          <SupplyPriceEditor {...props} />
        )}
        <UnitCostLine supply={supply} />
        {changed && (
          <p className="form-notice">
            A mudança fica no rascunho: confira e salve na barra de cima.
          </p>
        )}
      </div>
      <div className="cost-section">
        <h3>Entra em</h3>
        <UsageList names={usageNamesOf(supply.id, view)} />
      </div>
      <CostHistorySections supply={supply} />
    </Dialog>
  );
}
