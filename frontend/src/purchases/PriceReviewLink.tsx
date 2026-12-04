import { Link } from 'react-router-dom';
import { expenseEditLink } from '../history/history-link';

/**
 * Tag "Preço a conferir" que leva ao Caixa da noite com o gasto aberto em edição, onde o admin
 * ajusta o valor dos itens (2026-12-04: a tag sozinha não dizia onde conferir).
 *
 * @example <PriceReviewLink businessDate="2026-12-04" expenseId={31} />
 */
export function PriceReviewLink({
  businessDate,
  expenseId,
}: {
  businessDate: string;
  expenseId: number;
}) {
  return (
    <Link
      className="tag text-xs"
      data-tone="warning"
      to={expenseEditLink(businessDate, expenseId)}
      title="Abrir o gasto no Caixa para ajustar o valor dos itens"
    >
      Preço a conferir
    </Link>
  );
}
