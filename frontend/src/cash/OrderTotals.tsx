import { BadgePercent } from 'lucide-react';
import { centsToMoney, formatMoney, moneyToCents } from '../api/money';
import type { Order } from '../api/types';
import { minusMoney } from './discount/discount-labels';
import type { OrderFormState } from './use-order-form';

interface OrderTotalsProps {
  form: OrderFormState;
  editing: Order | null;
  /** A tecla Desconto (card 23, 2026-12-30): só no PC. */
  withDiscountKey?: boolean;
}

/** Na edição (2026-10-15): o valor salvo, o de agora e a diferença, antes de salvar. */
function EditDifference({
  editing,
  totalCents,
}: {
  editing: Order | null;
  totalCents: number;
}) {
  if (!editing) return null;
  const diff = totalCents - moneyToCents(editing.amount);
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
  return (
    <p className="edit-difference" data-direction={Math.sign(diff)}>
      Antes {formatMoney(editing.amount)} → agora{' '}
      {formatMoney(centsToMoney(totalCents))}
      {diff !== 0 && ` (${sign}${formatMoney(centsToMoney(Math.abs(diff)))})`}
    </p>
  );
}

/** O caixa digita o código do gerente antes de a janela abrir; o admin entra direto. */
function DiscountKey({ form }: { form: OrderFormState }) {
  const { available, open } = form.discountWindow;
  if (!available) return null;
  return (
    <button
      type="button"
      className="toggle-key toggle-key-sm order-discount-key"
      aria-pressed={form.totals.discountCents > 0}
      title="Desconto, preço de custo ou brinde"
      onClick={() => void open()}
    >
      <BadgePercent aria-hidden />
      Desconto
    </button>
  );
}

/** O que soma e o que sai antes do Total; no balcão sem desconto, nada. */
function TotalParts({ form }: { form: OrderFormState }) {
  const { itemsCents, discountCents } = form.totals;
  const isDelivery = form.values.type === 'DELIVERY';
  if (!isDelivery && discountCents === 0) return null;
  return (
    <>
      <dt>Itens</dt>
      <dd>{formatMoney(centsToMoney(itemsCents))}</dd>
      {discountCents > 0 && (
        <>
          <dt>Desconto</dt>
          <dd>{minusMoney(discountCents)}</dd>
        </>
      )}
      {isDelivery && (
        <>
          <dt>Taxa</dt>
          <dd>{formatMoney(centsToMoney(form.totals.feeCents))}</dd>
        </>
      )}
    </>
  );
}

/**
 * Resumo de valores da comanda: no balcão só o Total; na entrega detalha Itens e Taxa, e com
 * desconto, Itens e Desconto.
 * Mostra também a diferença em relação ao valor anterior quando em edição.
 */
export function OrderTotals(props: OrderTotalsProps) {
  const { form, editing } = props;
  // O mesmo total que as partes do Dividir têm de somar (card 2).
  const { totalCents } = form.split;
  return (
    <>
      <dl className="order-totals">
        <TotalParts form={form} />
        <dt className="order-total-label">
          Total
          {props.withDiscountKey && <DiscountKey form={form} />}
        </dt>
        <dd className="order-total">{formatMoney(centsToMoney(totalCents))}</dd>
      </dl>
      <EditDifference editing={editing} totalCents={totalCents} />
    </>
  );
}
