import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { PrismaSupplyRepository } from './prisma-supply.repository.js';
import { SuppliesController } from './supplies.controller.js';
import { SUPPLY_REPOSITORY } from './supply-repository.js';
import { SupplyService } from './supply.service.js';

@Module({
  // Preço de venda pelo histórico do produto (PRODUCT_CHANGE_WRITER, Bloco 6).
  imports: [ProductsModule],
  controllers: [SuppliesController],
  providers: [
    ...BUSINESS_CLOCK_PROVIDERS,
    SupplyService,
    { provide: SUPPLY_REPOSITORY, useClass: PrismaSupplyRepository },
  ],
})
export class SuppliesModule {}
