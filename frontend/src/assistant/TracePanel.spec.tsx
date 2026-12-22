import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createAssistantApi } from '../api/assistant-api';
import type { TraceView } from '../api/assistant-types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { savedMessage } from '../test-support/fake-assistant-cards';
import { TracePanel } from './TracePanel';

const TRACE: TraceView = {
  run: {
    model: 'claude-haiku-5-5',
    provider: 'anthropic',
    status: 'COMPLETED',
    durationMs: 1200,
    inputTokens: 1000,
    outputTokens: 50,
    cachedTokens: 0,
    costMicroUsd: 1200,
    unverifiedCount: 1,
  },
  steps: [
    {
      index: 0,
      kind: 'MODEL',
      tool: null,
      input: null,
      output: null,
      outcome: null,
      durationMs: 800,
      inputTokens: 1000,
      outputTokens: 50,
      cachedTokens: 0,
    },
    {
      index: 1,
      kind: 'TOOL',
      tool: 'get_fiado_totals',
      input: { busca: 'ana' },
      output: { clientes: 2 },
      outcome: 'ok',
      durationMs: 40,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
    },
  ],
};

function show(trace: TraceView | null) {
  const client = new FakeApiClient();
  client.assistant.conversations = [
    {
      id: 3,
      title: 'fiado',
      channel: 'TAB',
      lastMessageAt: '2026-12-16T22:00:00.000Z',
      messages: [savedMessage({ id: 2, role: 'ASSISTANT', content: 'ok' })],
    },
  ];
  if (trace) client.assistant.clicks.traces[2] = trace;
  const api = createAssistantApi(client);
  render(<TracePanel messageId={2} load={api.trace} />);
  return { client, user: userEvent.setup() };
}

const traceCalls = (client: FakeApiClient) =>
  client.lines.filter((line) => line.endsWith('/trace'));

describe('TracePanel', () => {
  it('fechado por padrão: não busca nada', () => {
    const { client } = show(TRACE);

    expect(screen.getByText('Rastro').closest('details')).not.toHaveAttribute(
      'open',
    );
    expect(traceCalls(client)).toEqual([]);
  });

  it('abre e busca uma vez só: custo, tokens e cada passo com entrada e saída', async () => {
    const { client, user } = show(TRACE);

    await user.click(screen.getByText('Rastro'));
    const steps = await screen.findByRole('list', { name: 'Passos' });
    await user.click(screen.getByText('Rastro'));
    await user.click(screen.getByText('Rastro'));

    expect(traceCalls(client)).toEqual(['GET /assistant/messages/2/trace']);
    expect(
      screen.getByText(/claude-haiku-5-5 · 1,2 s · US\$ 0,0012/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '1.000 tokens de entrada, 50 de saída, 0 do cache · 1 valor não conferido',
      ),
    ).toBeInTheDocument();
    const [model, tool] = within(steps).getAllByRole('listitem');
    expect(model.textContent).toContain(
      'Modelo · 1.000 de entrada, 50 de saída · 0,8 s',
    );
    expect(tool.textContent).toContain('get_fiado_totals · ok · 0,04 s');
    const details = within(tool)
      .getByText('Entrada e saída')
      .closest('details');
    expect(details?.textContent).toContain('"busca": "ana"');
    expect(details?.textContent).toContain('"clientes": 2');
  });

  it('resposta sem execução: diz que não há rastro', async () => {
    const { user } = show(null);

    await user.click(screen.getByText('Rastro'));

    expect(
      await screen.findByText('Sem rastro para esta mensagem.'),
    ).toBeInTheDocument();
  });

  it('clique sem modelo: diz "sem modelo" e custo zero', async () => {
    const run = {
      ...TRACE.run!,
      provider: 'none',
      model: 'refine',
      costMicroUsd: 0,
    };
    const { user } = show({ run, steps: [TRACE.steps[1]] });

    await user.click(screen.getByText('Rastro'));

    expect(
      await screen.findByText(/Sem modelo \(clique\) · 1,2 s · US\$ 0,0000/),
    ).toBeInTheDocument();
  });
});
