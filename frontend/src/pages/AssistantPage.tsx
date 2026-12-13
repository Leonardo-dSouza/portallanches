import { useMemo } from 'react';
import { useApi } from '../api/api-context';
import { createAssistantApi, type AssistantApi } from '../api/assistant-api';
import { useEventStreamOpener } from '../api/event-stream-context';
import { AssistantWorkspace } from '../assistant/AssistantWorkspace';
import { useAssistantStatus } from '../assistant/use-assistant-status';
import { EmptyState } from '../components/EmptyState';
import { Skeleton } from '../components/Skeleton';

function DisabledNotice() {
  return (
    <EmptyState
      title="O assistente está desligado"
      hint="Falta configurar a chave da Anthropic no servidor. Sem ela, nenhuma pergunta sai daqui."
    />
  );
}

function AssistantBody({ api }: { api: AssistantApi }) {
  const open = useEventStreamOpener();
  const state = useAssistantStatus(api);
  if (state.kind === 'loading') {
    return <Skeleton label="Carregando o assistente" />;
  }
  if (state.kind === 'failed') {
    return (
      <p role="alert" className="assistant-error">
        {state.message}
      </p>
    );
  }
  if (!state.status.enabled) return <DisabledNotice />;
  return <AssistantWorkspace api={api} open={open} />;
}

/**
 * Aba Assistente do dono: perguntas sobre vendas, consumo, estoque, custos e compras, respondidas só com
 * os números do sistema (Etapa 1, só leitura).
 *
 * @example <AssistantPage />
 */
export function AssistantPage() {
  const api = useApi();
  const assistant = useMemo(() => createAssistantApi(api), [api]);
  return (
    <section className="assistant-page">
      <header className="cash-header">
        <div>
          <p className="eyebrow">Administração</p>
          <h1>Assistente</h1>
          <p className="hint">
            Pergunte com suas palavras. As respostas usam só os números do
            sistema, e cada uma mostra de onde veio.
          </p>
        </div>
      </header>
      <AssistantBody api={assistant} />
    </section>
  );
}
