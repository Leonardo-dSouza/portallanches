import { useCallback, useEffect, useState } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { AliasView } from '../api/assistant-types';

export interface Aliases {
  aliases: AliasView[];
  /** Relê depois de um "Lembrar que…". */
  refresh(): Promise<void>;
  remove(id: number): Promise<void>;
}

/** Falha ao listar deixa a lista vazia: os apelidos continuam valendo na busca do backend. */
const listOrEmpty = (api: AssistantApi): Promise<AliasView[]> =>
  api.listAliases().catch(() => []);

/**
 * Apelidos ensinados pelo dono (valem para todos), com os itens que cada um aponta.
 *
 * @example const { aliases, remove } = useAliases(api); await remove(3);
 */
export function useAliases(api: AssistantApi): Aliases {
  const [aliases, setAliases] = useState<AliasView[]>([]);
  useEffect(() => {
    let active = true;
    void listOrEmpty(api).then((loaded) => active && setAliases(loaded));
    return () => {
      active = false;
    };
  }, [api]);
  const refresh = useCallback(
    async () => setAliases(await listOrEmpty(api)),
    [api],
  );
  const remove = useCallback(
    async (id: number) => {
      // Falhou ao apagar: a lista relida mostra que o apelido continua lá.
      await api.deleteAlias(id).catch(() => undefined);
      await refresh();
    },
    [api, refresh],
  );
  return { aliases, refresh, remove };
}
