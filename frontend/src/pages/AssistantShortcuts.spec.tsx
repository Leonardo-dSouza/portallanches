import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { AnswerOption } from '../api/assistant-card-types';
import { EventStreamContext } from '../api/event-stream-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { SALES_CARD, savedMessage } from '../test-support/fake-assistant-cards';
import { FakeAssistantStream } from '../test-support/fake-assistant-routes';
import { AssistantPage } from './AssistantPage';

const REMEMBER: AnswerOption = {
  id: 'remember',
  kind: 'remember_alias',
  label: 'Lembrar que leite ninho é Leite em Pó',
  alias: 'leite ninho',
  itemKind: 'PRODUCT',
  itemIds: [24],
};

function salesClient(): FakeApiClient {
  const client = new FakeApiClient();
  client.assistant.conversations = [
    {
      id: 7,
      title: 'quantas cocas vendi?',
      channel: 'TAB',
      lastMessageAt: '2026-12-16T22:00:00.000Z',
      messages: [
        savedMessage({ id: 1, role: 'USER', content: 'quantas cocas vendi?' }),
        savedMessage({
          id: 2,
          role: 'ASSISTANT',
          content: 'Foram 20 cocas.',
          cards: [
            { ...SALES_CARD, options: [...SALES_CARD.options, REMEMBER] },
          ],
        }),
      ],
    },
  ];
  return client;
}

function renderPage(client: FakeApiClient) {
  render(
    <ApiContext.Provider value={client}>
      <EventStreamContext.Provider value={new FakeAssistantStream().opener}>
        <AssistantPage />
      </EventStreamContext.Provider>
    </ApiContext.Provider>,
  );
  return userEvent.setup();
}

async function openSales(client = salesClient()) {
  const user = renderPage(client);
  await user.click(
    await screen.findByRole('button', { name: /^quantas cocas vendi\?/ }),
  );
  await screen.findByRole('table', { name: /Vendas de cocas/ });
  return { client, user };
}

const conversation = () => screen.getByRole('list', { name: 'Conversa' });
const savedBar = () =>
  screen.getByRole('toolbar', { name: 'Perguntas salvas' });

describe('AssistantPage: perguntas salvas, apelidos e rastro', () => {
  it('"Fixar" cria a pergunta salva e ela aparece na barra', async () => {
    const { client, user } = await openSales();

    await user.click(screen.getByRole('button', { name: 'Fixar' }));

    const bar = await screen.findByRole('toolbar', {
      name: 'Perguntas salvas',
    });
    expect(
      within(bar).getByRole('button', {
        name: 'Vendas de cocas · esta semana',
      }),
    ).toBeInTheDocument();
    expect(client.calls).toContainEqual({
      method: 'POST',
      path: '/assistant/shortcuts',
      body: { messageId: 2, cardIndex: 0 },
    });
    expect(screen.getByRole('button', { name: 'Fixada' })).toBeDisabled();
  });

  it('clicar na pergunta salva roda sem modelo e acrescenta a pergunta e a resposta', async () => {
    const client = salesClient();
    client.assistant.clicks.shortcuts = [
      { id: 30, label: 'Cocas da semana', tool: 'get_product_sales' },
    ];
    const { user } = await openSales(client);

    await user.click(
      within(savedBar()).getByRole('button', { name: 'Cocas da semana' }),
    );

    expect(
      await within(conversation()).findByText('Vendas de cocas · novembro'),
    ).toBeInTheDocument();
    expect(within(conversation()).getByText('Cocas da semana')).toHaveClass(
      'assistant-question',
    );
    expect(client.calls).toContainEqual({
      method: 'POST',
      path: '/assistant/shortcuts/30/run',
      body: { conversationId: 7 },
    });
  });

  it('sem conversa aberta, a pergunta salva abre uma nova antes de rodar', async () => {
    const client = new FakeApiClient();
    client.assistant.clicks.shortcuts = [
      { id: 30, label: 'Cocas da semana', tool: 'get_product_sales' },
    ];
    const user = renderPage(client);

    await user.click(
      await screen.findByRole('button', { name: 'Cocas da semana' }),
    );

    expect(
      await within(conversation()).findByText('Vendas de cocas · novembro'),
    ).toBeInTheDocument();
    const lines = client.lines;
    expect(lines.indexOf('POST /assistant/conversations')).toBeLessThan(
      lines.indexOf('POST /assistant/shortcuts/30/run'),
    );
  });

  it('a 9ª pergunta salva mostra a mensagem do 409', async () => {
    const client = salesClient();
    client.assistant.clicks.shortcuts = Array.from(
      { length: 8 },
      (_, index) => ({
        id: 40 + index,
        label: `Salva ${index + 1}`,
        tool: 'get_product_sales',
      }),
    );
    const { user } = await openSales(client);

    await user.click(screen.getByRole('button', { name: 'Fixar' }));

    expect(await within(savedBar()).findByRole('alert')).toHaveTextContent(
      'Já há 8 perguntas salvas: esperado no máximo 8; apague uma antes de fixar outra',
    );
  });

  it('apelidos na coluna das conversas: "Lembrar" acrescenta e apagar tira', async () => {
    const { client, user } = await openSales();

    await user.click(screen.getByRole('button', { name: REMEMBER.label }));
    const aliases = await screen.findByRole('list', { name: 'Apelidos' });
    expect(within(aliases).getByText('leite ninho')).toBeInTheDocument();
    expect(within(aliases).getByText('Leite em Pó')).toBeInTheDocument();

    await user.click(
      within(aliases).getByRole('button', {
        name: 'Apagar o apelido "leite ninho"',
      }),
    );

    expect(screen.queryByRole('list', { name: 'Apelidos' })).toBeNull();
    expect(client.lines).toContain('DELETE /assistant/aliases/100');
  });

  it('"Rastro" ao lado de "De onde veio" busca o rastro da resposta', async () => {
    const { client, user } = await openSales();

    await user.click(screen.getByText('Rastro'));

    expect(
      await screen.findByText('Sem rastro para esta mensagem.'),
    ).toBeInTheDocument();
    expect(client.lines).toContain('GET /assistant/messages/2/trace');
  });
});
