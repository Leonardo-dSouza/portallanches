import type { z } from 'zod';
import type { CardDraft } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  ToolRunContext,
} from '../contracts/assistant-tool.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { strictInputSchema } from './json-schema.js';

/** Saída validada e, quando a ferramenta tem tabela, o cartão. */
export type ToolRun = { output: unknown; card: CardDraft | null };

export type ToolBinding<Input, Output> = {
  tool: AssistantTool<Input, Output>;
  description: string;
  label: string;
  input: z.ZodType<Input>;
  output: z.ZodType<Output>;
  /** O que o modelo lê, quando a saída inteira pesa demais (o cartão usa sempre a inteira). */
  forModel?: (output: Output) => Output;
  /** Pode ler o banco (a série por mês lê a primeira venda para o botão "Desde o início"). */
  card?: (
    output: Output,
    input: Input,
  ) => CardDraft | null | Promise<CardDraft | null>;
};

/** Ferramenta com os tipos apagados: entra `unknown`, sai validado. */
export type BoundTool = {
  name: string;
  description: string;
  label: string;
  inputSchema: Record<string, unknown>;
  run(rawInput: unknown, context: ToolRunContext): Promise<ToolRun>;
};

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'entrada'}: ${issue.message}`)
    .join('; ');
}

/** Valida a entrada (erro volta ao modelo), chama com a sessão e as evidências e valida a saída. */
function validatedRun<Input, Output>(
  binding: ToolBinding<Input, Output>,
): BoundTool['run'] {
  const { tool } = binding;
  return async (rawInput, context) => {
    const parsed = binding.input.safeParse(rawInput);
    if (!parsed.success) {
      const issues = describeIssues(parsed.error);
      throw new ToolInputError(`Entrada inválida para ${tool.name}: ${issues}`);
    }
    const output = binding.output.parse(
      await tool.handle({
        input: () => parsed.data,
        user: () => context.user,
        evidence: () => context.evidence,
      }),
    );
    const card = (await binding.card?.(output, parsed.data)) ?? null;
    return { output: binding.forModel?.(output) ?? output, card };
  };
}

/**
 * Junta a ferramenta aos schemas. A saída é `.strict()`: campo a mais é erro, não vaza para o modelo.
 *
 * @example bindTool({ tool, description, label, input, output }).run({ busca: 'pão' }, { user: admin, evidence })
 */
export function bindTool<Input, Output>(
  binding: ToolBinding<Input, Output>,
): BoundTool {
  return {
    name: binding.tool.name,
    description: binding.description,
    label: binding.label,
    inputSchema: strictInputSchema(binding.input),
    run: validatedRun(binding),
  };
}
