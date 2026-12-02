import { useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createStockApi } from '../api/stock-api';
import { createSupplyApi } from '../api/supply-api';
import { LoadFailure } from '../catalog/LoadFailure';
import { Skeleton } from '../components/Skeleton';
import { toDateKey } from '../history/date-keys';
import { StockList } from '../stock/StockList';
import { useStockData } from '../stock/use-stock-data';

interface StockPageProps {
  /** Só para os testes fixarem "hoje" (`AAAA-MM-DD`); em uso normal é a data local. */
  today?: string;
}

/** Estoque (caixa e admin): lista única dos insumos que controlam estoque, com Ajustar e movimentações. */
export function StockPage({ today }: StockPageProps) {
  const [todayKey] = useState(() => today ?? toDateKey(new Date()));
  const api = useApi();
  const stock = useMemo(() => createStockApi(api), [api]);
  const supplies = useMemo(() => createSupplyApi(api), [api]);
  const { data, error, reload } = useStockData(stock, supplies);
  if (error) return <LoadFailure message={error} onRetry={reload} />;
  if (!data) return <Skeleton label="Carregando o estoque…" rows={5} />;
  return (
    <section>
      <header className="cash-header">
        <div>
          <p className="eyebrow">Insumos</p>
          <h1>Estoque</h1>
        </div>
      </header>
      <StockList
        stock={stock}
        items={data.items}
        sections={data.sections}
        today={todayKey}
        onAdjusted={reload}
      />
    </section>
  );
}
