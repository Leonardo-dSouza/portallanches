import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-client';
import { ApiContext } from '../api/api-context';
import { EventStreamContext } from '../api/event-stream-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  PAO_FORECAST_CARD,
  savedMessage,
} from '../test-support/fake-assistant-cards';
import { FakeAssistantStream } from '../test-support/fake-assistant-routes';
import { AssistantPage } from './AssistantPage';

const FORECAST_SOURCE = {
  tool: 'forecast_supply_order',
  label: 'Previsão de pedido',
};

function renderPage(
  client = new FakeApiClient(),
  stream = new FakeAssistantStream(),
) {
  render(
    <ApiContext.Provider value={client}>
      <EventStreamContext.Provider value={stream.opener}>
        <AssistantPage />
      </EventStreamContext.Provider>
    </ApiContext.Provider>,
  );
  return { client, stream, user: userEvent.setup() };
}

const questionField = () =>
  screen.findByRole('textbox', { name: 'Sua pergunta' });

async function askByTyping(
  user: ReturnType<typeof userEvent.setup>,
  text: string,
) {
  await user.type(await questionField(), text);
  await user.click(screen.getByRole('button', { name: 'Perguntar' }));
}

const conversation = () => screen.getByRole('list', { name: 'Conversa' });

describe('AssistantPage', () => {
  it('sem chave no servidor mostra desligado e não tem campo de pergunta', async () => {
    const client = new FakeApiClient();
    client.assistant.status = { enabled: false, model: 'claude-haiku-5-5' };
    renderPage(client);

    expect(
      await screen.findByText('O assistente está desligado'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Sua pergunta' })).toBeNull();
  });

  it('pergunta numa conversa nova: etapa, cartão, texto e "De onde veio"', async () => {
    const { client, stream, user } = renderPage();
    stream.script = [
      { type: 'step', ...FORECAST_SOURCE },
      { type: 'card', card: PAO_FORECAST_CARD },
      { type: 'delta', text: 'Peça 40 pães ' },
      { type: 'delta', text: 'para sexta.' },
      {
        type: 'done',
        messageId: 9,
        sources: [FORECAST_SOURCE],
        unverified: [],
      },
    ];

    await askByTyping(user, 'quanto pão pedir para sexta?');

    expect(
      await screen.findByText('Peça 40 pães para sexta.'),
    ).toBeInTheDocument();
    expect(
      within(conversation()).getByText('quanto pão pedir para sexta?'),
    ).toBeInTheDocument();
    const card = screen.getByRole('figure', {
      name: 'Pedir de Pão de hambúrguer',
    });
    expect(within(card).getByText('40')).toBeInTheDocument();
    expect(within(card).getByText('Folga de 10%')).toBeInTheDocument();
    await user.click(screen.getByText('De onde veio'));
    expect(screen.getByText('Previsão de pedido')).toBeVisible();
    expect(stream.asked).toEqual([
      {
        path: '/assistant/conversations/1/messages',
        body: { text: 'quanto pão pedir para sexta?' },
      },
    ]);
    expect(client.lines).toContain('POST /assistant/conversations');
    expect(await questionField()).toHaveValue('');
  });

  it('mostra a etapa e o texto chegando, com o envio travado até o fim', async () => {
    const { stream, user } = renderPage();
    stream.script = [
      { type: 'step', tool: 'get_fiado_totals', label: 'Fiado em aberto' },
      { type: 'delta', text: 'São 2 clientes' },
      { type: 'done', messageId: 3, sources: [], unverified: [] },
    ];
    stream.pauseBefore = 2;

    await askByTyping(user, 'quanto tenho de fiado?');

    const consultas = await screen.findByRole('list', {
      name: 'Consultas feitas',
    });
    expect(within(consultas).getByText('Fiado em aberto')).toBeInTheDocument();
    expect(screen.getByText('São 2 clientes')).toBeInTheDocument();
    await user.type(await questionField(), 'e o estoque?');
    expect(screen.getByRole('button', { name: 'Perguntar' })).toBeDisabled();

    stream.release();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Perguntar' })).toBeEnabled(),
    );
    expect(screen.queryByRole('list', { name: 'Consultas feitas' })).toBeNull();
  });

  it('enquanto não chega texto, avisa que está consultando', async () => {
    const { stream, user } = renderPage();
    stream.script = [
      { type: 'done', messageId: 3, sources: [], unverified: [] },
    ];
    stream.pauseBefore = 0;

    await askByTyping(user, 'oi');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Consultando os números…',
    );
    stream.release();
  });

  it('resposta trocada pelo aviso: some o texto inventado', async () => {
    const { stream, user } = renderPage();
    const notice = 'Não consegui conferir os valores desta resposta.';
    stream.script = [
      { type: 'delta', text: 'Você faturou R$ 999.999,00.' },
      { type: 'replace', text: notice },
      { type: 'done', messageId: 4, sources: [], unverified: [] },
    ];

    await askByTyping(user, 'quanto faturei?');

    expect(await screen.findByText(notice)).toBeInTheDocument();
    expect(screen.queryByText(/999\.999/)).toBeNull();
  });

  it('erro no stream: a mensagem aparece e a pergunta fica', async () => {
    const { stream, user } = renderPage();
    stream.script = [
      { type: 'delta', text: 'Vou ver' },
      {
        type: 'error',
        code: 'PROVIDER_NO_CREDIT',
        message: 'O crédito da Anthropic acabou.',
      },
    ];

    await askByTyping(user, 'quanto vendi ontem?');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O crédito da Anthropic acabou.',
    );
    expect(
      within(conversation()).getByText('quanto vendi ontem?'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Vou ver')).toBeNull();
  });

  it('recusa antes do stream (cota do dia): mensagem, e a pergunta volta para o campo', async () => {
    const { stream, user } = renderPage();
    stream.rejection = new ApiError(
      429,
      'Chegamos ao limite de perguntas de hoje.',
      'ASSISTANT_DAILY_LIMIT',
    );

    await askByTyping(user, 'mais uma?');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chegamos ao limite de perguntas de hoje.',
    );
    expect(await questionField()).toHaveValue('mais uma?');
    expect(screen.queryByRole('list', { name: 'Conversa' })).toBeNull();
  });

  it('Enter envia e Shift+Enter só quebra a linha', async () => {
    const { stream, user } = renderPage();
    stream.script = [
      { type: 'done', messageId: 2, sources: [], unverified: [] },
    ];

    await user.type(
      await questionField(),
      'linha 1{Shift>}{Enter}{/Shift}linha 2',
    );
    expect(stream.asked).toEqual([]);
    await user.type(await questionField(), '{Enter}');

    await waitFor(() =>
      expect(stream.asked[0]?.body).toEqual({ text: 'linha 1\nlinha 2' }),
    );
  });

  it('abre uma conversa da lista com as mensagens e o "De onde veio" gravados', async () => {
    const client = new FakeApiClient();
    client.assistant.conversations = [
      {
        id: 7,
        title: 'quanto tenho de fiado?',
        channel: 'TAB',
        lastMessageAt: '2026-12-15T22:00:00.000Z',
        messages: [
          savedMessage({
            id: 1,
            role: 'USER',
            content: 'quanto tenho de fiado?',
          }),
          savedMessage({
            id: 2,
            role: 'ASSISTANT',
            content: 'São 2 clientes, R$ 200,00 no total.',
            sources: [{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }],
          }),
        ],
      },
    ];
    const { user } = renderPage(client);

    await user.click(
      await screen.findByRole('button', { name: /^quanto tenho de fiado\?/ }),
    );

    expect(
      await screen.findByText('São 2 clientes, R$ 200,00 no total.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^quanto tenho de fiado\?/ }),
    ).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('De onde veio')).toBeInTheDocument();
  });

  it('na lista, só a conversa do WhatsApp diz de onde veio', async () => {
    const client = new FakeApiClient();
    const talk = { lastMessageAt: '2026-12-15T22:00:00.000Z', messages: [] };
    client.assistant.conversations = [
      { ...talk, id: 5, title: 'estoque de queijo', channel: 'TAB' },
      { ...talk, id: 6, title: 'vendas de ontem', channel: 'WHATSAPP' },
    ];
    renderPage(client);

    const fromTab = await screen.findByRole('button', {
      name: /^estoque de queijo/,
    });
    const fromPhone = screen.getByRole('button', { name: /^vendas de ontem/ });

    expect(fromTab).toHaveTextContent(/15\/12$/);
    expect(fromPhone).toHaveTextContent(/15\/12 · WhatsApp$/);
  });

  it('apaga uma conversa depois de confirmar', async () => {
    const client = new FakeApiClient();
    client.assistant.conversations = [
      {
        id: 5,
        title: 'estoque de queijo',
        channel: 'TAB',
        lastMessageAt: '2026-12-15T22:00:00.000Z',
        messages: [],
      },
    ];
    const { user } = renderPage(client);

    await user.click(
      await screen.findByRole('button', {
        name: 'Apagar a conversa "estoque de queijo"',
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Apagar esta conversa?',
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Apagar conversa' }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /estoque de queijo/ }),
      ).toBeNull(),
    );
    expect(client.lines).toContain('DELETE /assistant/conversations/5');
  });
});
