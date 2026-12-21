import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { AssistantTool } from '../contracts/assistant-tool.js';
import {
  callWith,
  OWNER,
  OWNER_CONTEXT,
  PAO,
  PII,
} from '../tools/tool-fakes.fixture.js';
import { AssistantToolkit } from './assistant-toolkit.js';
import { bindTool } from './bound-tool.js';
import { fakeToolkit } from './toolkit-fakes.fixture.js';

const realToolkit = fakeToolkit;

const period = { periodo: { preset: 'este_mes' } };
const VALID_INPUTS: Record<string, unknown> = {
  get_sales_summary: period,
  get_sales_by_weekday: period,
  get_sales_breakdown: { por: 'bairro' },
  get_top_products: period,
  get_product_sales: { busca: 'coca' },
  get_sales_by_month: { deMes: '2026-10', ateMes: '2026-11' },
  get_expenses_summary: period,
  get_supply_consumption: { insumoId: PAO, ...period },
  forecast_supply_order: { insumoId: PAO, dias: ['sexta', 'sabado'] },
  get_stock_status: { filtro: 'todos' },
  get_supply_prices: { busca: 'queijo', ...period },
  get_product_costs: { filtro: 'todos', busca: null },
  get_fiado_totals: {},
  calcular: {
    operacao: 'soma',
    unidade: 'reais',
    parcelas: [
      { rotulo: 'a', valor: '10.00', sinal: '+' },
      { rotulo: 'b', valor: '20.00', sinal: '+' },
    ],
  },
};

/** Valores do `calcular` de VALID_INPUTS ditos pelo dono. */
const CALC_CONTEXT = {
  ...OWNER_CONTEXT,
  evidence: { ...OWNER_CONTEXT.evidence, questions: ['soma 10 e 20'] },
};

// Limites do modo strict somando todas as ferramentas de uma chamada (docs da API, "Schema complexity limits").
// O adaptador desligou o strict em 2026-12-21 (a gramática das 13 passou do limite interno, que não tem
// número público); a conta fica como orçamento para quando o strict voltar só nas ferramentas críticas.
// 2026-12-21 (Etapa 1.6): com 14 ferramentas e período opcional em todas, a soma geral passa dos opcionais; o
// orçamento vale para as críticas, as que recebem nome, id ou valores e não só um período.
const STRICT_LIMITS = { tools: 20, optional: 24, unions: 16 };
const CRITICAL_TOOLS = [
  'get_product_sales',
  'get_supply_consumption',
  'forecast_supply_order',
  'get_stock_status',
  'get_supply_prices',
  'calcular',
];

type SchemaLoad = { optional: number; unions: number };

/** Parâmetros opcionais e com união (anyOf/type lista) do JSON Schema, contando os aninhados. */
function schemaLoad(node: unknown): SchemaLoad {
  const total = { optional: 0, unions: 0 };
  for (const object of objectNodes(node)) {
    const properties = (object.properties ?? {}) as Record<string, SchemaNode>;
    const required = (object.required ?? []) as string[];
    for (const [key, property] of Object.entries(properties)) {
      if (!required.includes(key)) total.optional += 1;
      if ('anyOf' in property || Array.isArray(property.type))
        total.unions += 1;
    }
  }
  return total;
}

type SchemaNode = Record<string, unknown>;
const UNSUPPORTED = [
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'pattern',
  '$schema',
];

/** Todos os objetos do JSON Schema, inclusive os de dentro de anyOf e items. */
function objectNodes(node: unknown): SchemaNode[] {
  if (Array.isArray(node)) return node.flatMap(objectNodes);
  if (node === null || typeof node !== 'object') return [];
  const children = Object.values(node).flatMap(objectNodes);
  return [node as SchemaNode, ...children];
}

/** Ferramenta de teste que falha do jeito pedido. */
class FakeFailingTool implements AssistantTool<
  { quebra: string },
  { ok: boolean }
> {
  readonly name = 'fake_failing';

  async handle(call: {
    input(): { quebra: string };
  }): Promise<{ ok: boolean }> {
    const how = call.input().quebra;
    if (how === 'http400')
      throw new BadRequestException(
        'Data inválida "2026-13-01": esperado AAAA-MM-DD',
      );
    if (how === 'banco')
      throw new Error('connect ECONNREFUSED 10.0.0.5:5432 senha=xyz');
    return { ok: true, extra: 'campo a mais' } as { ok: boolean };
  }
}

const failing = new AssistantToolkit([
  bindTool({
    tool: new FakeFailingTool(),
    description: 'teste',
    label: 'Teste',
    input: z.strictObject({ quebra: z.string() }),
    output: z.strictObject({ ok: z.boolean() }),
  }),
]);

describe('AssistantToolkit', () => {
  it('as críticas cabem nos limites do modo strict: ferramentas, opcionais e uniões', () => {
    const definitions = realToolkit().definitions();
    const critical = definitions.filter((tool) =>
      CRITICAL_TOOLS.includes(tool.name),
    );
    const load = schemaLoad(critical.map((tool) => tool.inputSchema));

    expect(critical).toHaveLength(CRITICAL_TOOLS.length);
    expect(definitions.length).toBeLessThanOrEqual(STRICT_LIMITS.tools);
    expect(load.optional).toBeLessThanOrEqual(STRICT_LIMITS.optional);
    expect(load.unions).toBeLessThanOrEqual(STRICT_LIMITS.unions);
  });

  it('ferramentas com descrição e entrada no formato do modo strict', () => {
    const definitions = realToolkit().definitions();
    const objects = objectNodes(definitions.map((tool) => tool.inputSchema));

    expect(definitions.map((tool) => tool.name).sort()).toEqual(
      Object.keys(VALID_INPUTS).sort(),
    );
    expect(definitions.every((tool) => tool.description.length > 20)).toBe(
      true,
    );
    for (const node of objects.filter((item) => item.type === 'object')) {
      expect(node.additionalProperties).toBe(false);
    }
    for (const key of UNSUPPORTED) {
      expect(objects.some((node) => key in node)).toBe(false);
    }
  });

  it('roda com a entrada válida e devolve o rótulo do "De onde veio"; previsão leva o cartão', async () => {
    const toolkit = realToolkit();

    const found = await toolkit.run(
      'get_fiado_totals',
      VALID_INPUTS.get_fiado_totals,
      OWNER_CONTEXT,
    );
    const forecast = await toolkit.run(
      'forecast_supply_order',
      VALID_INPUTS.forecast_supply_order,
      OWNER_CONTEXT,
    );

    expect(found).toMatchObject({ ok: true, label: 'Fiado em aberto' });
    expect(forecast).toMatchObject({
      ok: true,
      card: { body: { kind: 'forecast' }, options: [] },
    });
    expect(found).toMatchObject({ card: null });
  });

  it('série por mês: cartão com os botões de intervalo, que leem a primeira venda', async () => {
    const monthly = await realToolkit().run(
      'get_sales_by_month',
      VALID_INPUTS.get_sales_by_month,
      OWNER_CONTEXT,
    );

    expect(monthly).toMatchObject({
      ok: true,
      card: { body: { kind: 'monthly_sales' } },
    });
    const card = monthly.ok ? monthly.card : null;
    expect(card?.options.map((option) => option.id)).toEqual([
      'ultimos_3_meses',
      'ultimos_6_meses',
      'desde_o_inicio',
    ]);
  });

  it('userId na entrada é recusado: o usuário só vem da sessão', async () => {
    const outcome = await realToolkit().run(
      'get_fiado_totals',
      { userId: 99 },
      OWNER_CONTEXT,
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok === false && outcome.error).toContain(
      'Entrada inválida para get_fiado_totals',
    );
  });

  it('ferramenta que não existe: erro com a lista das que existem', async () => {
    const outcome = await realToolkit().run('apagar_tudo', {}, OWNER_CONTEXT);

    expect(outcome.ok === false && outcome.error).toContain(
      '"apagar_tudo" não existe',
    );
  });

  it('erro de entrada nosso volta ao modelo; erro de banco vira aviso genérico', async () => {
    const toolkit = realToolkit();

    const missing = await toolkit.run(
      'get_supply_consumption',
      { insumoId: 99, ...period },
      OWNER_CONTEXT,
    );
    const http = await failing.run(
      'fake_failing',
      { quebra: 'http400' },
      OWNER_CONTEXT,
    );
    const database = await failing.run(
      'fake_failing',
      { quebra: 'banco' },
      OWNER_CONTEXT,
    );

    expect(missing.ok === false && missing.error).toContain(
      'Insumo 99 não existe',
    );
    expect(http.ok === false && http.error).toContain(
      'Data inválida "2026-13-01"',
    );
    expect(database.ok === false && database.error).toContain(
      'Falha ao consultar',
    );
    expect(JSON.stringify(database)).not.toContain('ECONNREFUSED');
    // O refino responde 422 ao erro de entrada e 503 à falha do banco.
    expect([missing, http, database]).toMatchObject([
      { cause: 'input' },
      { cause: 'input' },
      { cause: 'unavailable' },
    ]);
  });

  it('saída com campo fora do schema não passa (vira aviso genérico)', async () => {
    const outcome = await failing.run(
      'fake_failing',
      { quebra: 'saida' },
      OWNER_CONTEXT,
    );

    expect(outcome.ok === false && outcome.error).toContain(
      'Falha ao consultar',
    );
  });

  it('nenhuma ferramenta devolve nome, telefone ou rua de cliente', async () => {
    const toolkit = realToolkit();

    for (const [name, input] of Object.entries(VALID_INPUTS)) {
      const outcome = await toolkit.run(name, input, CALC_CONTEXT);
      expect(outcome.ok, name).toBe(true);
      for (const secret of PII) {
        expect(JSON.stringify(outcome), name).not.toContain(secret);
      }
    }
  });
});

describe('callWith', () => {
  it('entrega a entrada e o dono da sessão', () => {
    const call = callWith({ a: 1 });

    expect(call.input()).toEqual({ a: 1 });
    expect(call.user()).toBe(OWNER);
  });
});
