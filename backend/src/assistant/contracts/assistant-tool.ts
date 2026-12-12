// Contrato das ferramentas, espelhando o Stardust (`Tool.handle(mcp)`, `Mcp.getInput()`, `getAccountId()`):
// a entrada vem validada pelo toolkit e o usuário vem só da sessão verificada, nunca da entrada.
import type { SessionUser } from '../../auth/session-user.js';

export interface ToolCall<Input> {
  input(): Input;
  user(): SessionUser;
}

export interface AssistantTool<Input, Output> {
  /** Nome que o modelo usa para chamar (snake_case). */
  readonly name: string;
  handle(call: ToolCall<Input>): Promise<Output>;
}

/** Definição neutra que o adaptador do modelo converte para o formato do provedor. */
export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

/** Data de negócio de hoje (`YYYY-MM-DD`, fuso da lanchonete), injetada para os testes. */
export type BusinessToday = () => string;
