import { useCallback, type Dispatch } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { ShortcutView } from '../api/assistant-types';
import { errorMessage } from '../api/error-message';
import type { ChatAction } from './chat-state';
import { ensureConversation } from './open-conversation';

/** Roda uma pergunta salva; verdadeiro quando a resposta chegou. */
export type ShortcutRun = (shortcut: ShortcutView) => Promise<boolean>;

interface RunDeps {
  api: AssistantApi;
  dispatch: Dispatch<ChatAction>;
}

async function runInConversation(
  deps: RunDeps,
  shortcut: ShortcutView,
  current: number | null,
  signal: AbortSignal,
): Promise<boolean> {
  const conversationId = await ensureConversation(deps, current);
  deps.dispatch({ type: 'clicked', question: shortcut.label });
  const message = await deps.api.runShortcut(shortcut.id, conversationId);
  if (!signal.aborted) deps.dispatch({ type: 'appended', message });
  return true;
}

/**
 * Pergunta salva: o rótulo aparece como pergunta e a resposta (só o cartão, sem modelo) vem em seguida; sem
 * conversa aberta, abre uma nova. Falha vira o alerta da conversa.
 *
 * @example const run = useShortcutRun({ api, dispatch }, chat.conversationId, nextSignal); await run(atalho);
 */
export function useShortcutRun(
  deps: RunDeps,
  current: number | null,
  nextSignal: () => AbortSignal,
): ShortcutRun {
  const { api, dispatch } = deps;
  return useCallback<ShortcutRun>(
    async (shortcut) => {
      const signal = nextSignal();
      try {
        return await runInConversation(
          { api, dispatch },
          shortcut,
          current,
          signal,
        );
      } catch (error) {
        if (!signal.aborted)
          dispatch({ type: 'rejected', message: errorMessage(error) });
        return false;
      }
    },
    [api, dispatch, current, nextSignal],
  );
}
