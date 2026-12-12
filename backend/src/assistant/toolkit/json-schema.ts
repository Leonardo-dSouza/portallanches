// O modo strict da API aceita só parte do JSON Schema (skill claude-api, "JSON Schema Limitations"): sem
// limites numéricos, de tamanho de texto ou de lista. O zod continua cobrando esses limites na entrada.
import { z } from 'zod';

const UNSUPPORTED = new Set([
  '$schema',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
]);

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function stripUnsupported(node: Json): Json {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, stripUnsupported(value)]),
  );
}

/**
 * JSON Schema da entrada de uma ferramenta, no formato que o modo strict aceita.
 *
 * @example strictInputSchema(z.strictObject({ busca: z.string().max(60) })) // { type: 'object', properties: { busca: { type: 'string' } }, ... }
 */
export function strictInputSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { io: 'input' }) as Json;
  return stripUnsupported(raw) as Record<string, unknown>;
}
