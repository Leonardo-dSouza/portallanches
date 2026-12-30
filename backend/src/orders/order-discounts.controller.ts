import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SessionUser } from '../auth/session-user.js';
import {
  DiscountReleaseService,
  type DiscountReleaseView,
} from './discount-release.service.js';

/** A tecla Desconto da comanda (card 23, 2026-12-30). */
@Controller()
export class OrderDiscountsController {
  constructor(
    @Inject(DiscountReleaseService)
    private readonly releases: DiscountReleaseService,
  ) {}

  /** `{ productIds, managerPassword? | releaseId? }`: sem o código, 403 e nenhum custo. */
  @Post('orders/discount-release')
  @HttpCode(200)
  release(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
  ): Promise<DiscountReleaseView> {
    return this.releases.release(user, body);
  }
}
