interface DiscountedPriceProps {
  /** Preço pago (com o desconto do item). */
  paid: string;
  /** Preço cheio, para o riscado; null quando não teve desconto. */
  gross: string | null;
  format(value: string): string;
}

/** Leitura em voz com o "R$", sem repetir quando o formato já traz. */
const spoken = (text: string): string =>
  text.startsWith('R$') ? text : `R$ ${text}`;

/**
 * Preço com desconto do item (2026-12-19): o cheio riscado e o pago ao lado; sem desconto, só o
 * pago. Nota, Preços, histórico e quadro do insumo mostram igual.
 *
 * @example <DiscountedPrice paid="6.79" gross="7.15" format={formatAmount} /> // ~~7,15~~ 6,79
 */
export function DiscountedPrice({ paid, gross, format }: DiscountedPriceProps) {
  if (gross === null) return <>{format(paid)}</>;
  return (
    <span
      aria-label={`${spoken(format(paid))}, sem desconto ${spoken(format(gross))}`}
    >
      <s className="price-gross">{format(gross)}</s> {format(paid)}
    </span>
  );
}
