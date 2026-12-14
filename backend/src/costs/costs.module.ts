import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { COST_REPOSITORY } from './cost-repository.js';
import { CostService } from './cost.service.js';
import { CostsController } from './costs.controller.js';
import { PrismaCostRepository } from './prisma-cost.repository.js';

/**
 * Módulo da área de custos do PDV: cálculo e projeção de margens, fichas técnicas e salvamento.
 */
@Module({
  // Preço de venda pelo histórico do produto (PRODUCT_CHANGE_WRITER, Bloco 6).
  imports: [ProductsModule],
  controllers: [CostsController],
  providers: [
    ...BUSINESS_CLOCK_PROVIDERS,
    CostService,
    { provide: COST_REPOSITORY, useClass: PrismaCostRepository },
  ],
  exports: [CostService],
})
export class CostsModule {}
