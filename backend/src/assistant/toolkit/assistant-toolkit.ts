import { HttpException } from '@nestjs/common';
import type { SessionUser } from '../../auth/session-user.js';
import type { ToolDefinition } from '../contracts/assistant-tool.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import type { BoundTool, ToolCard } from './bound-tool.js';

export type ToolOutcome =
  | { ok: true; name: string; label: string; output: unknown; card?: ToolCard }
  | { ok: false; name: string; label: string; error: string };

const GENERIC_FAILURE =
  'Falha ao consultar os dados agora. Diga ao dono que não conseguiu consultar; não invente números.';

/** Só mensagens escritas por nós voltam ao modelo; erro de banco ou de formato vira o aviso genérico. */
function messageFor(error: unknown): string {
  if (error instanceof ToolInputError) return error.message;
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.message;
  }
  return GENERIC_FAILURE;
}

/**
 * A lista fechada de ferramentas do assistente: definições para o modelo e execução validada.
 *
 * @example await toolkit.run('find_supply', { busca: 'pão' }, admin) // { ok: true, output: { matches: [...] }, ... }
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
    user: SessionUser,
  ): Promise<ToolOutcome> {
    const tool = this.byName.get(name);
    if (!tool) {
      const known = [...this.byName.keys()].join(', ');
      const error = `Ferramenta "${name}" não existe: esperado uma de [${known}]`;
      return { ok: false, name, label: name, error };
    }
    try {
      const output = await tool.run(rawInput, user);
      return { ok: true, name, label: tool.label, output, card: tool.card };
    } catch (error) {
      return { ok: false, name, label: tool.label, error: messageFor(error) };
    }
  }
}
