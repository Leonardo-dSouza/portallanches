import type { CostSheetView, CostSupply } from '../api/cost-types';
import { formatAmount, formatMoney } from '../api/money';
import type {
  SupplyLastPrice,
  SupplyLastPricesMap,
} from '../api/purchase-types';
import {
  BASE_DIFF_TEXT_CLASS,
  baseDiffTone,
  formatBaseDiffWords,
  formatDayMonth,
} from '../purchases/invoice-format';
import {
  countSupplyUsage,
  formatChoiceLabel,
  formatUnitPrice,
  formatUsedIn,
  isProducedSupply,
  type SupplyGroup,
  unitCostFormula,
} from './base-price-values';
import { activeChoiceOf } from './supply-cost-values';
import type { CostDraft } from './use-cost-draft';

/** "usado em 12 lanches · 1 ficha"; sem uso, diz que não entra em nada. */
function usedInText(lanches: number, fichas: number): string {
  const used = formatUsedIn(lanches, fichas);
  return used === '—' ? 'não entra em lanche' : `usado em ${used}`;
}

function InsumoNameCell({ name, usedIn }: { name: string; usedIn: string }) {
  // Sem onClick próprio: o clique sobe para a linha; o botão dá o foco e o Enter do teclado.
  return (
    <td className="supply-name-cell">
      <button type="button" className="supply-name">
        {name}
      </button>
      <span className="supply-used-in">{usedIn}</span>
    </td>
  );
}

function PurchaseCell({
  supply,
  draft,
  isProduced,
}: {
  supply: CostSupply;
  draft: CostDraft;
  isProduced: boolean;
}) {
  if (isProduced) {
    return (
      <td className="supply-purchase">
        <span className="text-muted">o custo vem da ficha em Produção</span>
      </td>
    );
  }
  const change = draft.changes.basePrices.find((b) => b.supplyId === supply.id);
  const choice = activeChoiceOf(undefined, change, supply);
  const price = change ? change.basePrice : supply.basePrice;
  const saved = draft.sheet?.snapshot.supplies.find((s) => s.id === supply.id);
  return (
    <td className="supply-purchase">
      <span>
        {`${formatChoiceLabel(choice, supply.countUnit)} por `}
        <strong>{price ? formatMoney(price) : 'sem preço'}</strong>
      </span>
      {change && saved?.basePrice && (
        <s className="cell-was">{formatMoney(saved.basePrice)}</s>
      )}
      {change && <span className="tag tag-brand">alterado</span>}
    </td>
  );
}

function UnitCostCell({
  supply,
  incomplete,
}: {
  supply: CostSupply;
  incomplete: boolean;
}) {
  if (!supply.unitCost)
    return (
      <td>
        <span className="text-muted">sem custo</span>
      </td>
    );
  const formula = unitCostFormula(supply.basePrice, supply.baseQuantity);
  return (
    <td className="supply-unit-cost">
      <strong>{formatUnitPrice(supply.unitCost)}</strong>{' '}
      <span>por {supply.countUnit}</span>
      {formula && <span className="supply-formula">({formula})</span>}
      {incomplete && <span className="tag tag-danger">incompleto</span>}
    </td>
  );
}

/**
 * Última compra do insumo, de nota ou de gasto, com a diferença sobre a base em palavras
 * (2026-12-02: "-27,6%" verde solto não dizia se pagou mais ou menos).
 */
function LastPriceCell({ lastPrice }: { lastPrice?: SupplyLastPrice }) {
  if (!lastPrice) {
    return (
      <td>
        <span className="text-muted">—</span>
      </td>
    );
  }
  const paid = formatAmount(lastPrice.paidPerUnit);
  const day = formatDayMonth(lastPrice.issuedAt);
  return (
    <td className="supply-last-price">
      <span>
        {`${paid} · ${lastPrice.vendorName} · ${day}`}
        {lastPrice.source === 'expense' && (
          <span className="tag tag-muted">gasto</span>
        )}
      </span>
      <span className={BASE_DIFF_TEXT_CLASS[baseDiffTone(lastPrice)]}>
        {formatBaseDiffWords(lastPrice.diffPercent)}
      </span>
    </td>
  );
}

/** Propriedades de uma linha de insumo na lista de custos. */
export interface SupplyCostRowProps {
  supply: CostSupply;
  view: CostSheetView;
  draft: CostDraft;
  lastPrice?: SupplyLastPrice;
  onSelectSupply(supply: CostSupply): void;
}

/**
 * Linha só de leitura da lista de insumos: como compra, custo de 1 unidade e a última compra.
 * Clicar na linha abre o painel do insumo, onde o preço se edita (2026-12-02).
 *
 * @example <SupplyCostRow supply={acem} view={view} draft={draft} onSelectSupply={open} />
 */
export function SupplyCostRow(props: SupplyCostRowProps) {
  const { supply, view, draft, onSelectSupply } = props;
  const isProduced = isProducedSupply(supply.id, view, draft);
  const { lanches, fichas } = countSupplyUsage(supply.id, view);
  const usedIn = usedInText(lanches, fichas);
  return (
    <tr className="supply-cost-row" onClick={() => onSelectSupply(supply)}>
      <InsumoNameCell
        name={supply.name}
        usedIn={isProduced ? `ficha de produção · ${usedIn}` : usedIn}
      />
      <PurchaseCell supply={supply} draft={draft} isProduced={isProduced} />
      <UnitCostCell
        supply={supply}
        incomplete={view.incompleteSupplyIds.includes(supply.id)}
      />
      <LastPriceCell lastPrice={props.lastPrice} />
    </tr>
  );
}

/** Propriedades das linhas de uma seção do estoque. */
export interface SectionRowsProps {
  group: SupplyGroup;
  view: CostSheetView;
  draft: CostDraft;
  lastPrices?: SupplyLastPricesMap;
  onSelectSupply(supply: CostSupply): void;
}

/**
 * Linhas de uma seção do estoque, com cabeçalho de grupo e suas linhas de insumo.
 *
 * @example <SectionRows group={group} view={view} draft={draft} onSelectSupply={open} />
 */
export function SectionRows(props: SectionRowsProps) {
  return (
    <>
      <tr className="section-group bg-sunken/60 font-semibold">
        <td colSpan={4}>{props.group.name}</td>
      </tr>
      {props.group.supplies.map((supply) => (
        <SupplyCostRow
          key={supply.id}
          supply={supply}
          view={props.view}
          draft={props.draft}
          lastPrice={props.lastPrices?.[supply.id]}
          onSelectSupply={props.onSelectSupply}
        />
      ))}
    </>
  );
}
