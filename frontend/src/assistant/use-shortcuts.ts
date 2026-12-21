import { useCallback, useEffect, useState } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { ShortcutView } from '../api/assistant-types';
import { errorMessage } from '../api/error-message';

export interface Shortcuts {
  shortcuts: ShortcutView[];
  /** Última recusa (ex.: 409 do limite de 8); some no próximo acerto. */
  error: string | null;
  /** Fixa o cartão `cardIndex` da resposta `messageId`; verdadeiro quando gravou. */
  pin(messageId: number, cardIndex: number): Promise<boolean>;
  rename(id: number, label: string): Promise<void>;
  remove(id: number): Promise<void>;
}

/** Lista que se mexe só pelo servidor: cada mudança relê a lista inteira (são no máximo 8). */
function useShortcutList(api: AssistantApi) {
  const [shortcuts, setShortcuts] = useState<ShortcutView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setShortcuts(await api.listShortcuts());
  }, [api]);
  useEffect(() => {
    let active = true;
    void api.listShortcuts().then(
      (loaded) => active && setShortcuts(loaded),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [api]);
  return { shortcuts, error, setError, reload };
}

type Attempt = (change: () => Promise<unknown>) => Promise<boolean>;

/** Uma mudança no servidor: deu certo, limpa o erro e relê; falhou, guarda a mensagem (ex.: o 409). */
function useAttempt(
  reload: () => Promise<void>,
  setError: (message: string | null) => void,
): Attempt {
  return useCallback<Attempt>(
    async (change) => {
      try {
        await change();
        setError(null);
        await reload();
        return true;
      } catch (failure) {
        setError(errorMessage(failure));
        return false;
      }
    },
    [reload, setError],
  );
}

/**
 * Perguntas salvas do dono: listar, fixar um cartão, renomear e apagar. Rodar fica com a conversa
 * (`useShortcutRun`).
 *
 * @example const saved = useShortcuts(api); await saved.pin(42, 0);
 */
export function useShortcuts(api: AssistantApi): Shortcuts {
  const { shortcuts, error, setError, reload } = useShortcutList(api);
  const attempt = useAttempt(reload, setError);
  return {
    shortcuts,
    error,
    pin: (messageId, cardIndex) =>
      attempt(() => api.createShortcut({ messageId, cardIndex })),
    rename: async (id, label) =>
      void (await attempt(() => api.renameShortcut(id, label))),
    remove: async (id) => void (await attempt(() => api.deleteShortcut(id))),
  };
}
