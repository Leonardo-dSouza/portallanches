import { useState } from 'react';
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

/** Lanches mostrados antes do "mais N": a mussarela entra em 33 e empurrava o histórico. */
const USAGE_PREVIEW = 12;

function UsageList({ names }: { names: string[] }) {
  const [showAll, setShowAll] = useState(false);
  if (names.length === 0) {
    return <p className="hint">Não entra em nenhum lanche.</p>;
  }
  const hidden = showAll ? 0 : Math.max(0, names.length - USAGE_PREVIEW);
  return (
    <ul className="supply-panel-usage">
      {names.slice(0, names.length - hidden).map((name) => (
        <li key={name}>{name}</li>
      ))}
      {hidden > 0 && (
        <li className="supply-panel-more">
          <button type="button" onClick={() => setShowAll(true)}>
            {`mais ${hidden}`}
          </button>
        </li>
      )}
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
    <Dialog
      title={supply.name}
      onClose={onClose}
      wide
      className="supply-history-dialog"
    >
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
