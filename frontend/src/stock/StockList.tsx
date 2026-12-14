import { SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { formatQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockItem, SupplySection } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { SwitchField } from '../components/SwitchField';
import { AdjustStockDialog } from './AdjustStockDialog';
import { SectionedRows } from './SectionedRows';
import { SectionFilterBar } from './SectionFilterBar';
import type { SectionGroup } from './supply-sections';
import { alertsOf, formatNextExpiry, isCritical } from './stock-view';
import { SupplyMovementsDialog } from './SupplyMovementsDialog';
import { useSectionFilter } from './use-section-filter';

interface StockListProps {
  stock: StockApi;
  items: StockItem[];
  sections: SupplySection[];
  today: string;
  onAdjusted(): void;
}

function activateRowOnKey(
  event: KeyboardEvent<HTMLTableRowElement>,
  onOpen: () => void,
) {
  if (event.target !== event.currentTarget) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  onOpen();
}

function StockAlertsCell({ alerts }: { alerts: ReturnType<typeof alertsOf> }) {
  return (
    <td data-label={alerts.length > 0 ? 'Alerta' : undefined}>
      <div className="alert-tags">
        {alerts.map((alert) => (
          <span key={alert.label} className="tag" data-tone={alert.tone}>
            {alert.label}
          </span>
        ))}
      </div>
    </td>
  );
}

function StockRow({
  item,
  today,
  onSelect,
  onAdjust,
}: {
  item: StockItem;
  today: string;
  onSelect(item: StockItem): void;
  onAdjust(item: StockItem): void;
}) {
  const alerts = alertsOf(item, today);
  return (
    <tr
      tabIndex={0}
      aria-label={`Movimentações de ${item.name}`}
      data-clickable="true"
      data-critical={alerts.length > 0}
      onClick={() => onSelect(item)}
      onKeyDown={(event) => activateRowOnKey(event, () => onSelect(item))}
    >
      <td>
        <span className="stock-name">{item.name}</span>
      </td>
      <td className="num strong" data-label="Saldo">
        {formatQuantity(item.quantity)} {item.countUnit}
      </td>
      <td data-label="Vence">{formatNextExpiry(item)}</td>
      <StockAlertsCell alerts={alerts} />
      <td className="row-actions">
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={(event) => {
            event.stopPropagation();
            onAdjust(item);
          }}
        >
          <SlidersHorizontal aria-hidden />
          Ajustar
        </button>
      </td>
    </tr>
  );
}

function OnlyAlertToggle(props: {
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <div className="catalog-toggle">
      <SwitchField
        label="Só com alerta"
        Icon={TriangleAlert}
        checked={props.checked}
        onChange={props.onChange}
      />
    </div>
  );
}

function StockSummary({ items }: { items: StockItem[] }) {
  const alertCount = items.filter(isCritical).length;
  return (
    <p className="hint stock-summary">
      {alertCount === 0
        ? 'Nenhum insumo com alerta agora.'
        : `${alertCount} de ${items.length} insumos com alerta.`}
    </p>
  );
}

interface StockTableProps {
  groups: SectionGroup<StockItem>[];
  today: string;
  onSelect(item: StockItem): void;
  onAdjust(item: StockItem): void;
}

function StockTable({ groups, today, onSelect, onAdjust }: StockTableProps) {
  return (
    <div className="card card-flush">
      <div className="table-scroll">
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Insumo</th>
              <th className="num">Saldo</th>
              <th>Vence</th>
              <th>Alerta</th>
              <th />
            </tr>
          </thead>
          <SectionedRows
            groups={groups}
            columnCount={5}
            renderRow={(item) => (
              <StockRow
                key={item.supplyId}
                item={item}
                today={today}
                onSelect={onSelect}
                onAdjust={onAdjust}
              />
            )}
          />
        </table>
      </div>
    </div>
  );
}

interface StockDialogsProps {
  stock: StockApi;
  today: string;
  selected: StockItem | null;
  adjusting: StockItem | null;
  onAdjusted(): void;
  onCloseMovements(): void;
  onCloseAdjust(): void;
}

/** As janelas da lista: as movimentações do insumo clicado e o Ajustar. */
function StockDialogs(props: StockDialogsProps) {
  const { stock, today, selected, adjusting } = props;
  return (
    <>
      {selected && (
        <SupplyMovementsDialog
          supply={selected}
          stock={stock}
          today={today}
          onClose={props.onCloseMovements}
        />
      )}
      {adjusting && (
        <AdjustStockDialog
          item={adjusting}
          stock={stock}
          onSaved={props.onAdjusted}
          onClose={props.onCloseAdjust}
        />
      )}
    </>
  );
}

/**
 * Lista única dos insumos que controlam estoque, com saldo, próxima validade,
 * alertas, diálogo de movimentações ao clicar no nome e botão Ajustar.
 *
 * @example <StockList stock={stock} items={items} sections={sections} today="2026-09-25" onAdjusted={reload} />
 */
export function StockList({
  stock,
  items,
  sections,
  today,
  onAdjusted,
}: StockListProps) {
  const [onlyAlert, setOnlyAlert] = useState(false);
  const [selectedSupply, setSelectedSupply] = useState<StockItem | null>(null);
  const [adjusting, setAdjusting] = useState<StockItem | null>(null);

  const shown = onlyAlert ? items.filter(isCritical) : items;
  const view = useSectionFilter(shown, sections);

  if (items.length === 0)
    return (
      <EmptyState
        title="Nenhum insumo controla estoque"
        hint="O admin liga Controla estoque em Cadastros → Insumos."
      />
    );

  return (
    <div>
      <StockSummary items={items} />
      <SectionFilterBar
        sections={sections}
        filter={view.filter}
        counts={view.counts}
        onChange={view.setFilter}
      />
      <OnlyAlertToggle checked={onlyAlert} onChange={setOnlyAlert} />
      <StockTable
        groups={view.groups}
        today={today}
        onSelect={setSelectedSupply}
        onAdjust={setAdjusting}
      />
      <StockDialogs
        stock={stock}
        today={today}
        selected={selectedSupply}
        adjusting={adjusting}
        onAdjusted={onAdjusted}
        onCloseMovements={() => setSelectedSupply(null)}
        onCloseAdjust={() => setAdjusting(null)}
      />
    </div>
  );
}
