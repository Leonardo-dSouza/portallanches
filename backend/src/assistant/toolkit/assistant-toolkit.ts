import { HttpException } from '@nestjs/common';
import type {
  ToolDefinition,
  ToolRunContext,
} from '../contracts/assistant-tool.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import type { CardDraft } from '../contracts/answer-parts.js';
import type { BoundTool } from './bound-tool.js';

export type ToolOutcome =
  | {
      ok: true;
      name: string;
      label: string;
      output: unknown;
      card: CardDraft | null;
    }
  | {
      ok: false;
      name: string;
      label: string;
      error: string;
      /** `input`: entrada recusada (mensagem nossa); `unavailable`: banco ou erro inesperado (aviso genérico). */
      cause: 'input' | 'unavailable';
    };

type ToolFailure = Extract<ToolOutcome, { ok: false }>;

const GENERIC_FAILURE =
  'Falha ao consultar os dados agora. Diga ao dono que não conseguiu consultar; não invente números.';

/** Só mensagens escritas por nós voltam ao modelo; erro de banco ou de formato vira o aviso genérico. */
function failureOf(error: unknown): Pick<ToolFailure, 'error' | 'cause'> {
  if (error instanceof ToolInputError) {
    return { error: error.message, cause: 'input' };
  }
  if (error instanceof HttpException && error.getStatus() < 500) {
    return { error: error.message, cause: 'input' };
  }
  return { error: GENERIC_FAILURE, cause: 'unavailable' };
}

/**
 * A lista fechada de ferramentas do assistente: definições para o modelo e execução validada.
 *
 * @example await toolkit.run('get_stock_status', { filtro: 'todos', busca: 'pão' }, { user: admin, evidence }) // { ok: true, output: { found: true, rows: [...] }, ... }
 */
export class AssistantToolkit {
  private readonly byName: Map<string, BoundTool>;

  constructor(tools: readonly BoundTool[]) {
    this.byName = new Map(tools.map((tool) => [tool.name, tool]));
  }

  definitions(): ToolDefinition[] {
    return [...this.byName.values()].map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
  }

  async run(
    name: string,
    rawInput: unknown,
    context: ToolRunContext,
  ): Promise<ToolOutcome> {
    const tool = this.byName.get(name);
    if (!tool) {
      const known = [...this.byName.keys()].join(', ');
      const error = `Ferramenta "${name}" não existe: esperado uma de [${known}]`;
      return { ok: false, name, label: name, error, cause: 'input' };
    }
    try {
      const { output, card } = await tool.run(rawInput, context);
      return { ok: true, name, label: tool.label, output, card };
    } catch (error) {
      return { ok: false, name, label: tool.label, ...failureOf(error) };
    }
  }
}
