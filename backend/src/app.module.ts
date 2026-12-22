import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { ClosingModule } from './closing/closing.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { StaffConsumptionModule } from './staff-consumption/staff-consumption.module.js';
import { FiadoModule } from './fiado/fiado.module.js';
import { PurchasesModule } from './purchases/purchases.module.js';
import { ReportModule } from './report/report.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { UsersModule } from './users/users.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { SuppliesModule } from './supplies/supplies.module.js';
import { StockModule } from './stock/stock.module.js';
import { ProductsModule } from './products/products.module.js';
import { CostsModule } from './costs/costs.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { LiveModule } from './live/live.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { WhatsappModule } from './whatsapp/whatsapp.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ClosingModule,
    OrdersModule,
    ExpensesModule,
    StaffConsumptionModule,
    FiadoModule,
    PurchasesModule,
    ReportModule,
    AnalyticsModule,
    CatalogModule,
    UsersModule,
    CustomersModule,
    SuppliesModule,
    StockModule,
    ProductsModule,
    CostsModule,
    SettingsModule,
    LiveModule,
    AssistantModule,
    WhatsappModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
