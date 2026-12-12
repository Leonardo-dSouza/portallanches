import type { z } from 'zod';
import type { SessionUser } from '../../auth/session-user.js';
import type { AssistantTool } from '../contracts/assistant-tool.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { strictInputSchema } from './json-schema.js';

/** Cartão que a aba monta com o resultado (só a previsão de pedido, na Etapa 1). */
export type ToolCard = 'forecast';

export type ToolBinding<Input, Output> = {
  tool: AssistantTool<Input, Output>;
  description: string;
  label: string;
  input: z.ZodType<Input>;
  output: z.ZodType<Output>;
  card?: ToolCard;
};

/** Ferramenta com os tipos apagados: entra `unknown`, sai validado. */
export type BoundTool = {
  name: string;
  description: string;
  label: string;
  inputSchema: Record<string, unknown>;
  card?: ToolCard;
  run(rawInput: unknown, user: SessionUser): Promise<unknown>;
};

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'entrada'}: ${issue.message}`)
    .join('; ');
}

/** Valida a entrada (erro volta ao modelo), chama com o usuário da sessão e valida a saída. */
function validatedRun<Input, Output>(
  binding: ToolBinding<Input, Output>,
): BoundTool['run'] {
  const { tool } = binding;
  return async (rawInput, user) => {
    const parsed = binding.input.safeParse(rawInput);
    if (!parsed.success) {
      const issues = describeIssues(parsed.error);
      throw new ToolInputError(`Entrada inválida para ${tool.name}: ${issues}`);
    }
    const output = await tool.handle({
      input: () => parsed.data,
      user: () => user,
    });
    return binding.output.parse(output);
  };
}

/**
 * Junta a ferramenta aos schemas. A saída é `.strict()`: campo a mais é erro, não vaza para o modelo.
 *
 * @example bindTool({ tool, description, label, input, output }).run({ busca: 'pão' }, admin)
 */
export function bindTool<Input, Output>(
  binding: ToolBinding<Input, Output>,
): BoundTool {
  return {
    name: binding.tool.name,
    description: binding.description,
    label: binding.label,
    inputSchema: strictInputSchema(binding.input),
    card: binding.card,
    run: validatedRun(binding),
  };
}
