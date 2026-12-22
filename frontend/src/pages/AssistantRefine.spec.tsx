import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-client';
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
  label: 'Lembrar que cocas é Coca-Cola 2L',
  alias: 'cocas',
  itemKind: 'PRODUCT',
  itemIds: [5],
};

/** Conversa 7: "quantas cocas vendi?" e a resposta 2 com a tabela de vendas. */
function clientWithSalesAnswer(): FakeApiClient {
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
          content: 'Foram 20 cocas, R$ 282,00 no total.',
          cards: [
            { ...SALES_CARD, options: [...SALES_CARD.options, REMEMBER] },
          ],
          unverified: ['R$ 282,00'],
        }),
      ],
    },
  ];
  return client;
}

async function openSalesConversation() {
  const client = clientWithSalesAnswer();
  const user = userEvent.setup();
  render(
    <ApiContext.Provider value={client}>
      <EventStreamContext.Provider value={new FakeAssistantStream().opener}>
        <AssistantPage />
      </EventStreamContext.Provider>
    </ApiContext.Provider>,
  );
  await user.click(
    await screen.findByRole('button', { name: /^quantas cocas vendi\?/ }),
  );
  await screen.findByRole('table', { name: /Vendas de cocas/ });
  return { client, user };
}

const periodButtons = () =>
  screen
    .getAllByRole('group', { name: 'Período' })
    .flatMap((group) => within(group).getAllByRole('button'));

describe('AssistantPage: cliques nos cartões', () => {
  it('"Novembro" refaz a consulta sem modelo, desliga os botões até voltar e acrescenta a resposta', async () => {
    const { client, user } = await openSalesConversation();
    let release = () => {};
    client.assistant.clicks.hold = new Promise<void>((resolve) => {
      release = resolve;
    });

    await user.click(screen.getByRole('button', { name: 'Novembro' }));

    expect(client.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/assistant/messages/2/refine',
      body: { cardIndex: 0, optionId: 'mes-2026-11' },
    });
    for (const button of periodButtons()) expect(button).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consultando os números…',
    );

    release();

    expect(
      await screen.findByText('Vendas de cocas · novembro'),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('table', { name: /Vendas de cocas/ }),
    ).toHaveLength(2);
    expect(
      periodButtons().every(
        (button) => !(button as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
  });

  it('consulta antiga: o 404 aparece no alerta', async () => {
    const { client, user } = await openSalesConversation();
    client.assistant.clicks.rejection = new ApiError(
      404,
      'Mensagem 2: consulta antiga; pergunte de novo (os passos guardados somem em 90 dias)',
    );

    await user.click(screen.getByRole('button', { name: 'Novembro' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Mensagem 2: consulta antiga; pergunte de novo',
    );
    expect(
      screen.getAllByRole('table', { name: /Vendas de cocas/ }),
    ).toHaveLength(1);
  });

  it('valor sem fonte aparece marcado "não conferido" no texto', async () => {
    await openSalesConversation();

    const mark = screen.getByTitle(
      'Valor calculado pelo assistente, não conferido com os números do sistema',
    );
    expect(mark).toHaveTextContent('⚠ R$ 282,00');
  });

  it('"Lembrar que…" grava o apelido pela opção do cartão', async () => {
    const { client, user } = await openSalesConversation();

    await user.click(screen.getByRole('button', { name: REMEMBER.label }));

    expect(
      await screen.findByRole('button', { name: 'Lembrado: cocas' }),
    ).toBeDisabled();
    expect(client.calls).toContainEqual({
      method: 'POST',
      path: '/assistant/aliases',
      body: { messageId: 2, cardIndex: 0, optionId: 'remember' },
    });
  });
});
