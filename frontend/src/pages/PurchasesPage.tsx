import { Receipt, Store, Tags } from 'lucide-react';
import { useState } from 'react';
import { SubSections } from '../components/SubSections';
import { PricesView } from '../purchases/PricesView';
import { PurchasesListView } from '../purchases/PurchasesListView';
import { purchasesRange } from '../purchases/purchases-range';
import { VendorsView } from '../purchases/VendorsView';

interface PurchasesPageProps {
  /** Só para os testes fixarem a data; em uso normal é o dia de hoje. */
  today?: Date;
}

/**
 * Compras (só admin, 2026-10-19): notas fiscais e gastos sem nota com itens lançados no
 * Caixa, reunidos para consultar sem o papel e comparar preços.
 */
export function PurchasesPage({ today }: PurchasesPageProps) {
  const [range] = useState(() => purchasesRange(today ?? new Date()));
  return (
    <section className="purchases-page">
      <header className="cash-header">
        <div>
          <p className="eyebrow">Administração</p>
          <h1>Compras</h1>
          <p className="hint mt-1">
            Notas e gastos com itens dos últimos 12 meses.
          </p>
        </div>
      </header>
      <SubSections
        variant="big"
        sections={[
          {
            id: 'purchases',
            label: 'Compras',
            icon: Receipt,
            render: () => <PurchasesListView range={range} />,
          },
          {
            id: 'prices',
            label: 'Preços',
            icon: Tags,
            render: () => <PricesView range={range} />,
          },
          {
            id: 'vendors',
            label: 'Mercados',
            icon: Store,
            render: () => <VendorsView range={range} />,
          },
        ]}
      />
    </section>
  );
}
