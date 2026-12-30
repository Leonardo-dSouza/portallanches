import { useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createStockApi } from '../api/stock-api';
import { createSupplyApi } from '../api/supply-api';
import { LoadFailure } from '../catalog/LoadFailure';
import { useOwnShellBar } from '../components/shell-bar-context';
import { ShellCorner } from '../components/ShellCorner';
import { Skeleton } from '../components/Skeleton';
import { toDateKey } from '../history/date-keys';
import { StockList } from '../stock/StockList';
import { useStockData } from '../stock/use-stock-data';

interface StockPageProps {
  /** Só para os testes fixarem "hoje" (`AAAA-MM-DD`); em uso normal é a data local. */
  today?: string;
}

function StockContent({ today }: { today: string }) {
  const api = useApi();
  const stock = useMemo(() => createStockApi(api), [api]);
  const supplies = useMemo(() => createSupplyApi(api), [api]);
  const { data, error, reload } = useStockData(stock, supplies);
  if (error) return <LoadFailure message={error} onRetry={reload} />;
  if (!data) return <Skeleton label="Carregando o estoque…" rows={5} />;
  return (
    <StockList
      stock={stock}
      items={data.items}
      sections={data.sections}
      today={today}
      onAdjusted={reload}
    />
  );
}

/** Estoque (caixa e admin): lista única dos insumos que controlam estoque, com Ajustar e movimentações. */
export function StockPage({ today }: StockPageProps) {
  const [todayKey] = useState(() => today ?? toDateKey(new Date()));
  if (useOwnShellBar())
    return (
      // `cash-screen`: a mesma moldura do Caixa, para a tecla que alterna as telas não sair do lugar.
      <section className="cash-screen">
        <header className="stock-top">
          <h1>Estoque</h1>
          <ShellCorner target="caixa" />
        </header>
        <StockContent today={todayKey} />
      </section>
    );
  return (
    <section>
      <header className="cash-header">
        <div>
          <p className="eyebrow">Insumos</p>
          <h1>Estoque</h1>
        </div>
      </header>
      <StockContent today={todayKey} />
    </section>
  );
}
