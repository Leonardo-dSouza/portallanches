import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CashDayScreen } from '../cash/CashDayScreen';
import type { TabId } from '../cash/CashTabs';
import { toDateKey } from '../history/date-keys';
import { linkedExpense } from '../history/history-link';

interface CashierPageProps {
  /** Só para os testes fixarem "hoje" (`AAAA-MM-DD`); em uso normal é a data local. */
  today?: string;
}

/**
 * Caixa: começa no "hoje" do servidor e deixa o usuário escolher outra data.
 * A `key` remonta a tela por data, então abas e formulários nunca misturam dias.
 */
export function CashierPage({ today }: CashierPageProps) {
  const [params] = useSearchParams();
  // A cada desenho: o Caixa guardado atrás do Estoque passaria o dia com a data de ontem.
  const todayKey = today ?? toDateKey(new Date());
  // `?data=&gasto=` vem do "Preço a conferir" de Compras (2026-12-04): abre a noite e o gasto.
  const [linked] = useState(() => linkedExpense(params, todayKey));
  const [date, setDate] = useState<string | null>(linked.date);
  const [initialTab, setInitialTab] = useState<TabId>();
  const pickDate = (picked: string | null, tab?: TabId) => {
    setDate(picked);
    setInitialTab(tab);
  };
  return (
    <CashDayScreen
      key={date ?? 'hoje'}
      date={date}
      today={todayKey}
      onPickDate={pickDate}
      initialTab={initialTab}
      editExpenseId={date === linked.date ? linked.expenseId : null}
    />
  );
}
