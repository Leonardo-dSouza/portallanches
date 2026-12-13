import { useEffect, useState } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { AssistantStatus } from '../api/assistant-types';
import { errorMessage } from '../api/error-message';

export type StatusState =
  | { kind: 'loading' }
  | { kind: 'ready'; status: AssistantStatus }
  | { kind: 'failed'; message: string };

/**
 * Se o assistente está ligado (há chave no servidor), lido uma vez ao abrir a aba.
 *
 * @example const state = useAssistantStatus(assistantApi); if (state.kind === 'ready') state.status.enabled;
 */
export function useAssistantStatus(api: AssistantApi): StatusState {
  const [state, setState] = useState<StatusState>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    const settle = (next: StatusState) => alive && setState(next);
    api.status().then(
      (status) => settle({ kind: 'ready', status }),
      (error: unknown) =>
        settle({ kind: 'failed', message: errorMessage(error) }),
    );
    return () => {
      alive = false;
    };
  }, [api]);
  return state;
}
