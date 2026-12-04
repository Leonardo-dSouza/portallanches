import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createCostApi, type CostApi } from '../api/cost-api';
import type { CostHistoryRow, CostSupply } from '../api/cost-types';
import { errorMessage } from '../api/error-message';
import { formatMoney } from '../api/money';
import { SupplyPriceHistory } from '../purchases/SupplyPriceHistory';
import { formatMovementDateTime } from '../stock/movement-format';
import { formatChoiceLabel, formatUnitCost } from './base-price-values';

/** Propriedades do histórico de preço base, custo e compras de um insumo. */
export interface CostHistorySectionsProps {
  supply: CostSupply;
  costApi?: CostApi;
}

function formatBasePriceChange(row: CostHistoryRow, countUnit: string): string {
  const oldPrice = row.oldBasePrice ? formatMoney(row.oldBasePrice) : '—';
  const newPrice = row.newBasePrice ? formatMoney(row.newBasePrice) : '—';
  const choice = {
    label: row.baseLabel,
    quantity: row.baseQuantity ?? '1',
  };
  const pack = formatChoiceLabel(choice, countUnit);
  return `${oldPrice} → ${newPrice} (${pack})`;
}

function formatUnitCostChange(row: CostHistoryRow, countUnit: string): string {
  const oldCost = formatUnitCost(row.oldUnitCost, countUnit);
  const newCost = formatUnitCost(row.newUnitCost, countUnit);
  return `${oldCost} → ${newCost}`;
}

function useCostHistory(costApi: CostApi, supplyId: number) {
  const [rows, setRows] = useState<CostHistoryRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    costApi
      .history(supplyId)
      .then((data) => active && (setRows(data), setLoading(false)))
      .catch(
        (err) => active && (setError(errorMessage(err)), setLoading(false)),
      );
    return () => {
      active = false;
    };
  }, [costApi, supplyId]);
  return { rows, loading, error };
}

function HistoryRowItem({
  row,
  countUnit,
}: {
  row: CostHistoryRow;
  countUnit: string;
}) {
  return (
    <tr>
      <td data-label="Data e hora">{formatMovementDateTime(row.createdAt)}</td>
      <td data-label="Quem">{row.userName}</td>
      <td data-label="Preço base">{formatBasePriceChange(row, countUnit)}</td>
      <td className="num" data-label="Custo por unidade">
        {formatUnitCostChange(row, countUnit)}
      </td>
    </tr>
  );
}

function HistoryTableHeader() {
  return (
    <thead>
      <tr>
        <th>Data e hora</th>
        <th>Quem</th>
        <th>Preço base</th>
        <th className="num">Custo por unidade</th>
      </tr>
    </thead>
  );
}

interface HistoryRowsProps {
  rows: CostHistoryRow[];
  countUnit: string;
}

function HistoryRows({ rows, countUnit }: HistoryRowsProps) {
  return (
    <div className="table-scroll">
      <table className="table table-stack">
        <HistoryTableHeader />
        <tbody>
          {rows.map((row, i) => (
            <HistoryRowItem
              key={`${row.createdAt}-${i}`}
              row={row}
              countUnit={countUnit}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface HistoryBodyProps {
  loading: boolean;
  error: string | null;
  rows: CostHistoryRow[] | null;
  countUnit: string;
}

function HistoryDialogBody({
  loading,
  error,
  rows,
  countUnit,
}: HistoryBodyProps) {
  if (loading) return <p className="hint">Carregando histórico…</p>;
  if (error) return <p className="form-error">{error}</p>;
  if (!rows || rows.length === 0) {
    return <p className="hint">Sem mudanças registradas ainda.</p>;
  }
  return <HistoryRows rows={rows} countUnit={countUnit} />;
}

function useResolvedCostApi(explicitApi?: CostApi) {
  const api = useApi();
  return useMemo(() => explicitApi ?? createCostApi(api), [explicitApi, api]);
}

/**
 * O histórico de um insumo: as mudanças de preço base e custo, e as compras (nota ou gasto).
 * Mora no painel do insumo em Custos (2026-12-02; antes era um diálogo só de histórico).
 *
 * @example <CostHistorySections supply={supply} />
 */
export function CostHistorySections({
  supply,
  costApi: explicitCostApi,
}: CostHistorySectionsProps) {
  const costApi = useResolvedCostApi(explicitCostApi);
  const { rows, loading, error } = useCostHistory(costApi, supply.id);
  return (
    <>
      <div className="cost-section">
        <h3>Preço base e custo</h3>
        <HistoryDialogBody
          loading={loading}
          error={error}
          rows={rows}
          countUnit={supply.countUnit}
        />
      </div>
      <div className="cost-section">
        <h3>Compras</h3>
        <SupplyPriceHistory supplyId={supply.id} />
      </div>
    </>
  );
}
