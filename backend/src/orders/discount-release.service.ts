import { Inject, Injectable } from '@nestjs/common';
import {
  MANAGER_AUTHORIZER,
  managerPasswordOf,
  type ManagerAuthorizer,
} from '../auth/manager-authorizer.js';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  parseBoundedList,
  parseId,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import {
  LAST_PAID_PRICES,
  type LastPaidPriceReader,
} from '../purchases/purchases.api.js';
import { DiscountReleases, type DiscountRelease } from './discount-releases.js';
import type { OrderInput } from './order-input.js';
import { ORDER_CATALOG, type OrderCatalog } from './orders.api.js';
import {
  productCosts,
  resoldSupplyOf,
  type ProductCost,
} from './product-costs.js';

/** Mesmo teto das linhas de um pedido. */
const MAX_PRODUCTS = 50;
const MAX_RELEASE_ID_LENGTH = 64;

/** O que a janela de desconto recebe depois do código: só aqui o caixa vê custo. */
export interface DiscountReleaseView {
  releaseId: string;
  expiresAt: string;
  costs: ProductCost[];
}

/** O desconto do pedido liberado: por quem, e a gravação que gasta a liberação. */
export interface DiscountApproval {
  /** O admin dono do código; null quando não precisou. */
  managerId: number | null;
  /** Roda a gravação; se ela falhar, a liberação volta a valer (ex.: 409 de estoque). */
  spend<T>(save: () => Promise<T>): Promise<T>;
}

/** Só o desconto escolhido agora pede o gerente: manter, reduzir ou tirar o salvo é livre. */
const hasNewDiscount = ({
  discount,
  items,
}: Pick<OrderInput, 'discount' | 'items'>): boolean =>
  Boolean(discount) || items.some((item) => Boolean(item.discount));

function releaseIdOf(raw: unknown, field: string): string | null {
  if (raw === undefined || raw === null) return null;
  return parseText(raw, field, MAX_RELEASE_ID_LENGTH);
}

/**
 * A liberação do gerente para dar desconto (card 23, 2026-12-30). A trava do caixa
 * (`CashierLockGuard`) não serve aqui: ela deixa passar tudo nos primeiros minutos.
 *
 * @example const { releaseId, costs } = await service.release(caixa, { productIds: [61], managerPassword });
 */
@Injectable()
export class DiscountReleaseService {
  private readonly releases = new DiscountReleases();

  constructor(
    @Inject(ORDER_CATALOG) private readonly catalog: OrderCatalog,
    @Inject(LAST_PAID_PRICES) private readonly prices: LastPaidPriceReader,
    @Inject(MANAGER_AUTHORIZER) private readonly manager: ManagerAuthorizer,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
  ) {}

  /** Com o código (ou uma liberação ainda válida), abre a janela e dá o último valor pago. */
  async release(
    user: SessionUser,
    body: unknown,
  ): Promise<DiscountReleaseView> {
    const fields = parseObject(body, 'liberação de desconto');
    const productIds = parseBoundedList(
      fields.productIds,
      'productIds',
      1,
      MAX_PRODUCTS,
    ).map((id, index) => parseId(id, `productIds[${index}]`));
    const id = releaseIdOf(fields.releaseId, 'releaseId');
    const release =
      this.releases.find(id, user.id, this.clock()) ??
      (await this.openFor(user, body));
    return {
      releaseId: release.id,
      expiresAt: release.expiresAt.toISOString(),
      costs: await this.costsOf(productIds),
    };
  }

  /**
   * Confere a liberação ao salvar. Vencida ou gasta, vale o código do gerente no corpo; sem ele, o
   * 403 `MANAGER_REQUIRED` abre a janela do código na tela.
   */
  async approve(
    user: SessionUser,
    input: Pick<OrderInput, 'discount' | 'items'>,
    body: unknown,
  ): Promise<DiscountApproval> {
    if (!hasNewDiscount(input)) return this.approvalOf(null);
    const { discountReleaseId } = parseObject(body, 'pedido');
    const id = releaseIdOf(discountReleaseId, 'discountReleaseId');
    const release = this.releases.take(id, user.id, this.clock());
    if (release || user.role === 'ADMIN') return this.approvalOf(release);
    const managerId = await this.manager.authorize(managerPasswordOf(body));
    return { ...this.approvalOf(null), managerId };
  }

  private approvalOf(release: DiscountRelease | null): DiscountApproval {
    return {
      managerId: release?.managerId ?? null,
      spend: async (save) => {
        try {
          return await save();
        } catch (failure) {
          if (release) this.releases.putBack(release);
          throw failure;
        }
      },
    };
  }

  private async openFor(
    user: SessionUser,
    body: unknown,
  ): Promise<DiscountRelease> {
    const managerId =
      user.role === 'ADMIN'
        ? null
        : await this.manager.authorize(managerPasswordOf(body));
    return this.releases.open(user.id, managerId, this.clock());
  }

  private async costsOf(productIds: number[]): Promise<ProductCost[]> {
    const today = toBusinessDate(this.clock(), this.timeZone);
    const products = await this.catalog.findProductsForSale(productIds, today);
    const supplyIds = products.flatMap(
      (product) => resoldSupplyOf(product)?.supplyId ?? [],
    );
    return productCosts(products, await this.prices.lastPaid(supplyIds));
  }
}
