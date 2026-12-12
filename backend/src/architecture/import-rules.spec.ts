import {
  assistantLayerViolations,
  crossModulePortImports,
  readImports,
} from './import-rules.fixture.js';

describe('readImports', () => {
  it('separa import de valor e import só de tipo', () => {
    const source = [
      "import { Injectable } from '@nestjs/common';",
      "import type { Clock } from '../common/clock.js';",
      "import { type Money, type Cents } from '../common/money.js';",
      "export { x } from './x.js';",
      "import './side-effect.js';",
    ].join('\n');

    expect(readImports(source)).toEqual([
      { specifier: '@nestjs/common', typeOnly: false },
      { specifier: '../common/clock.js', typeOnly: true },
      { specifier: '../common/money.js', typeOnly: true },
      { specifier: './x.js', typeOnly: false },
      { specifier: './side-effect.js', typeOnly: false },
    ]);
  });
});

describe('crossModulePortImports', () => {
  it('acusa porta de outro módulo, com origem e destino', () => {
    const files = [
      {
        path: 'src/analytics/analytics.service.ts',
        source: "import { REPORT_SOURCE } from '../report/report-source.js';",
      },
    ];

    expect(crossModulePortImports(files)).toEqual([
      'src/analytics/analytics.service.ts -> src/report/report-source.ts',
    ]);
  });

  it('ignora porta do próprio módulo, helpers puros e a pasta common', () => {
    const files = [
      {
        path: 'src/stock/stock.service.ts',
        source: [
          "import { STOCK_REPOSITORY } from './stock-repository.js';",
          "import { fefo } from '../orders/stock-needs.js';",
          "import { CLOCK } from '../common/clock.js';",
        ].join('\n'),
      },
    ];

    expect(crossModulePortImports(files)).toEqual([]);
  });

  it('conta adaptador Prisma de outro módulo como porta', () => {
    const files = [
      {
        path: 'src/report/report.service.ts',
        source: "import { x } from '../orders/prisma-order-items.js';",
      },
    ];

    expect(crossModulePortImports(files)).toEqual([
      'src/report/report.service.ts -> src/orders/prisma-order-items.ts',
    ]);
  });
});

describe('assistantLayerViolations', () => {
  const file = (path: string, source: string) => ({ path, source });

  it('proíbe Nest, Prisma e SDK no domínio e nos contratos', () => {
    const files = [
      file(
        'src/assistant/domain/order-forecast.ts',
        "import { Injectable } from '@nestjs/common';",
      ),
      file(
        'src/assistant/contracts/assistant-model.ts',
        "import Anthropic from '@anthropic-ai/sdk';",
      ),
    ];

    expect(assistantLayerViolations(files)).toEqual([
      'src/assistant/domain/order-forecast.ts importa @nestjs/common',
      'src/assistant/contracts/assistant-model.ts importa @anthropic-ai/sdk',
    ]);
  });

  it('deixa a ferramenta importar só o tipo de um serviço de outro módulo', () => {
    const files = [
      file(
        'src/assistant/tools/get-sales-summary.tool.ts',
        [
          "import type { AnalyticsService } from '../../analytics/analytics.service.js';",
          "import { StockService } from '../../stock/stock.service.js';",
        ].join('\n'),
      ),
    ];

    expect(assistantLayerViolations(files)).toEqual([
      'src/assistant/tools/get-sales-summary.tool.ts importa ../../stock/stock.service.js',
    ]);
  });

  it('só runtime/anthropic importa o SDK da Anthropic', () => {
    const files = [
      file(
        'src/assistant/runtime/anthropic/anthropic-model.ts',
        "import Anthropic from '@anthropic-ai/sdk';",
      ),
      file(
        'src/assistant/assistant.module.ts',
        "import Anthropic from '@anthropic-ai/sdk';",
      ),
    ];

    expect(assistantLayerViolations(files)).toEqual([
      'src/assistant/assistant.module.ts importa @anthropic-ai/sdk',
    ]);
  });
});
