import { useEffect, useState } from 'react';
import { SETTLE_MS, whenQuiet } from './when-quiet';

/** Com até 3 entregas, uma embaixo da outra; da 4ª em diante a coluna alarga (2026-12-29). */
const WIDE_FROM = 4;

/**
 * Se a coluna Entrega usa a largura dobrada, com dois cartões por linha. Alarga na hora em que a
 * 4ª chega; ao voltar para 3, espera o caixa ficar parado, para as teclas não saírem do lugar
 * debaixo do mouse.
 *
 * @example useWideDelivery(columns.delivery.length) // true com 4 ou mais
 */
export function useWideDelivery(deliveries: number, ms = SETTLE_MS): boolean {
  const needed = deliveries >= WIDE_FROM;
  const [wide, setWide] = useState(needed);
  if (needed && !wide) setWide(true);
  const pending = wide && !needed;
  useEffect(() => {
    if (!pending) return;
    return whenQuiet(ms, () => setWide(false));
  }, [pending, ms]);
  return wide || needed;
}
