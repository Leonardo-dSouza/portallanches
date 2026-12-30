import { useState } from 'react';
import type { ProductCost } from '../../api/types';
import type { DraftDiscount } from '../draft-discount';
import type { OrderFormContext } from '../order-form-submit';
import { NO_DISCOUNT, type FormDiscount } from '../order-discount-totals';

/** Onde o desconto cai: o pedido todo ou uma linha da comanda (pelo `id` dela). */
export type DiscountTargetId = 'order' | number;

/** A janela de desconto da comanda aberta (card 23, 2026-12-30). */
export interface DiscountWindow {
  /** O último valor pago de cada produto; null = janela fechada. */
  costs: ProductCost[] | null;
  /** A tecla Desconto aparece: há itens, não é iFood nem o + Item (que só acrescenta). */
  available: boolean;
  /** Pede a liberação (o caixa digita o código do gerente) e abre a janela. */
  open(): Promise<void>;
  close(): void;
  /** Dá, troca ou tira (null) o desconto de um alvo; os outros ficam como estão. */
  apply(target: DiscountTargetId, discount: DraftDiscount | null): void;
  setReason(reason: string): void;
}

function changeDiscount(
  ctx: OrderFormContext,
  change: Partial<FormDiscount>,
): void {
  ctx.setValues((current) => ({
    ...current,
    discount: { ...(current.discount ?? NO_DISCOUNT), ...change },
  }));
}

/** O corpo da liberação: o código digitado agora ou a liberação que esta comanda já tem. */
function releaseInputOf(ctx: OrderFormContext, managerPassword?: string) {
  const productIds = [
    ...new Set(ctx.items.lines.map((line) => line.productId)),
  ];
  if (managerPassword) return { productIds, managerPassword };
  const releaseId = ctx.values.discount?.releaseId;
  return { productIds, ...(releaseId && { releaseId }) };
}

/**
 * A liberação do gerente e o que a janela muda na comanda. Os custos ficam só enquanto a janela
 * está aberta: o caixa não os vê fora dela.
 *
 * @example const discountWindow = useDiscountWindow(ctx); await discountWindow.open();
 */
export function useDiscountWindow(ctx: OrderFormContext): DiscountWindow {
  const [costs, setCosts] = useState<ProductCost[] | null>(null);
  const release = async (managerPassword?: string) => {
    const input = releaseInputOf(ctx, managerPassword);
    const opened = await ctx.args.cash.releaseDiscount(input);
    changeDiscount(ctx, { releaseId: opened.releaseId });
    setCosts(opened.costs);
  };
  return {
    costs,
    available:
      ctx.items.lines.length > 0 &&
      ctx.values.type !== 'IFOOD' &&
      ctx.mode !== 'add',
    open: () => ctx.retry.run(release, 'Dar desconto'),
    close: () => setCosts(null),
    apply: (target, discount) =>
      target === 'order'
        ? changeDiscount(ctx, { order: discount })
        : ctx.items.setDiscount(target, discount),
    setReason: (reason) => changeDiscount(ctx, { reason }),
  };
}
