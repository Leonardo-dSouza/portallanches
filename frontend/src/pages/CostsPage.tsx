import { useMemo, useState, type ComponentProps } from 'react';
import { useApi } from '../api/api-context';
import { createCostApi } from '../api/cost-api';
import { SubSections } from '../components/SubSections';
import { DraftBar } from '../costs/DraftBar';
import { MenuCostTab } from '../costs/MenuCostTab';
import { ProductionTab } from '../costs/ProductionTab';
import { SaveCostsDialog } from '../costs/SaveCostsDialog';
import { totalBelowTarget } from '../costs/status-filter';
import { SuppliesCostTab } from '../costs/SuppliesCostTab';
import { useCostDraft, type CostDraft } from '../costs/use-cost-draft';

function CostsHeader() {
  return (
    <header className="cash-header">
      <div>
        <p className="eyebrow">Administração</p>
        <h1>Custos</h1>
        <p className="hint">
          Quanto custa fazer cada lanche, por quanto ele deveria sair e quanto
          sobra para você. Aqui só se calcula: o preço do cardápio muda em
          Cadastros.
        </p>
      </div>
    </header>
  );
}

/** As sub-abas da planilha sobre a vista atual (o impacto do rascunho, se houver). */
function CostSections({
  view,
  draft,
}: {
  view: ComponentProps<typeof SuppliesCostTab>['view'];
  draft: CostDraft;
}) {
  return (
    <SubSections
      sections={[
        {
          id: 'supplies',
          label: 'Insumos',
          render: () => <SuppliesCostTab view={view} draft={draft} />,
        },
        {
          id: 'production',
          label: 'Produção',
          render: () => <ProductionTab view={view} draft={draft} />,
        },
        {
          id: 'menu',
          label: 'Cardápio',
          count: totalBelowTarget(view),
          render: () => <MenuCostTab view={view} draft={draft} />,
        },
      ]}
    />
  );
}

/**
 * Tela de Custos do administrador: rascunho de custos, impacto antes/depois e sub-abas da planilha.
 *
 * @example <CostsPage />
 */
export function CostsPage() {
  const api = useApi();
  const costApi = useMemo(() => createCostApi(api), [api]);
  const draft = useCostDraft(costApi);
  const [saveOpen, setSaveOpen] = useState(false);

  const view = draft.preview ?? draft.sheet;
  const recipeIds = useMemo(
    () => new Set(draft.sheet?.snapshot.recipes.map((r) => r.supplyId) ?? []),
    [draft.sheet],
  );

  return (
    <section className="costs-page">
      <CostsHeader />

      <DraftBar
        count={draft.changeCount}
        impact={draft.preview?.impact}
        recipeSupplyIds={recipeIds}
        onDiscard={draft.discard}
        onReview={() => setSaveOpen(true)}
      />

      {view ? (
        <CostSections view={view} draft={draft} />
      ) : (
        <div className="skeleton">
          <div className="skeleton-line" />
        </div>
      )}

      {saveOpen && (
        <SaveCostsDialog draft={draft} onClose={() => setSaveOpen(false)} />
      )}
    </section>
  );
}
