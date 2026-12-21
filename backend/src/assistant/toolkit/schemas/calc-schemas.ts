import { z } from 'zod';
import type { CalcInput, CalcOutput } from '../../domain/calculation.js';

const OPERATIONS = [
  'soma',
  'subtracao',
  'media',
  'percentual',
  'razao',
] as const;
const UNITS = ['reais', 'quantidade'] as const;

const termSchema = z.strictObject({
  rotulo: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .describe('O que é o valor ("vendas de outubro")'),
  valor: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, {
      error: (issue) =>
        `Valor ${String(issue.input)} inválido: esperado número com ponto e até 2 casas ("4943.40")`,
    })
    .describe(
      'Copiado de uma consulta, de um cartão da conversa ou da pergunta ("4943.40")',
    ),
  sinal: z.enum(['+', '-']).describe('"-" subtrai a parcela na soma'),
});

export const calcInput: z.ZodType<CalcInput> = z.strictObject({
  operacao: z.enum(OPERATIONS),
  unidade: z
    .enum(UNITS)
    .describe('reais para dinheiro; quantidade para pedidos, unidades'),
  parcelas: z.array(termSchema).min(2).max(12),
});

export const calcOutput: z.ZodType<CalcOutput> = z.strictObject({
  operation: z.enum(OPERATIONS),
  unit: z.enum(UNITS),
  terms: z.array(
    z.strictObject({
      rotulo: z.string(),
      valor: z.string(),
      sinal: z.enum(['+', '-']),
    }),
  ),
  result: z.string(),
  expression: z.string(),
});
