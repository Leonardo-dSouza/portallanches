// Eventos do stream da aba (SSE sobre POST), na ordem em que podem chegar: step/delta/card repetem, depois
// replace (se a conferência trocou o texto) e por fim done ou error.
import type { AssistantErrorCode } from './assistant-run.js';
import type { MessageSource } from './conversation.js';

export type AssistantStreamEvent =
  | { type: 'step'; tool: string; label: string }
  | { type: 'delta'; text: string }
  | { type: 'card'; kind: 'forecast'; data: unknown }
  | { type: 'replace'; text: string }
  | { type: 'done'; messageId: number; sources: MessageSource[] }
  | { type: 'error'; code: AssistantErrorCode; message: string };

export type EmitEvent = (event: AssistantStreamEvent) => void;
