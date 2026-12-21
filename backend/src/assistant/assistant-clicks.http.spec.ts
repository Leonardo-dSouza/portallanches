import type { INestApplication } from '@nestjs/common';
import {
  call,
  NOW,
  SESSIONS,
  seedToolAnswer,
  startApp,
  type Method,
} from './assistant-http.fixture.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { FakeAliasRepository } from './persistence/learning-fakes.fixture.js';
import { PAO } from './tools/tool-fakes.fixture.js';

const CONSUMPTION = { insumoId: PAO, periodo: { preset: 'ultimas_4_semanas' } };

const CLICK_ROUTES: [Method, string][] = [
  ['post', '/assistant/messages/1/refine'],
  ['get', '/assistant/aliases'],
  ['post', '/assistant/aliases'],
  ['delete', '/assistant/aliases/1'],
  ['get', '/assistant/shortcuts'],
  ['post', '/assistant/shortcuts'],
  ['patch', '/assistant/shortcuts/1'],
  ['delete', '/assistant/shortcuts/1'],
  ['post', '/assistant/shortcuts/1/run'],
];

describe('rotas de clique do /assistant (refino, apelidos, perguntas salvas)', () => {
  let app: INestApplication;

  afterEach(() => app.close());

  it.each(CLICK_ROUTES)(
    '%s %s: 401 sem login e 403 para o caixa',
    async (method, path) => {
      app = await startApp();

      await call(app, method, path).expect(401);
      await call(app, method, path, 'caixa').expect(403);
    },
  );

  it('refino: 201 com a mensagem nova; corpo inválido 400; resposta de outro admin 404', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const mine = repository.seed({ userId: SESSIONS.admin.id });
    const others = repository.seed({ userId: SESSIONS.outro.id });
    const origin = await seedToolAnswer(
      repository,
      mine.id,
      'get_supply_consumption',
      CONSUMPTION,
    );
    const alien = await seedToolAnswer(
      repository,
      others.id,
      'get_supply_consumption',
      CONSUMPTION,
    );
    app = await startApp({ repository });
    const refine = (id: number, body: object) =>
      call(app, 'post', `/assistant/messages/${id}/refine`, 'admin').send(body);

    const created = await refine(origin, {
      cardIndex: 0,
      optionId: 'esta_semana',
    }).expect(201);
    await refine(origin, { cardIndex: 'zero', optionId: 'esta_semana' }).expect(
      400,
    );
    await refine(alien, { cardIndex: 0, optionId: 'esta_semana' }).expect(404);

    expect(created.body).toMatchObject({
      role: 'ASSISTANT',
      refineOf: origin,
      cards: [{ kind: 'supply_consumption', v: 1 }],
    });
  });

  it('apelidos: lista, apaga (204) e id que não existe é 404', async () => {
    const aliases = new FakeAliasRepository(() => NOW);
    const saved = await aliases.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });
    app = await startApp({ aliases });

    const listed = await call(app, 'get', '/assistant/aliases', 'admin').expect(
      200,
    );
    await call(app, 'delete', `/assistant/aliases/${saved.id}`, 'admin').expect(
      204,
    );
    await call(app, 'delete', `/assistant/aliases/${saved.id}`, 'admin').expect(
      404,
    );
    await call(app, 'post', '/assistant/aliases', 'admin')
      .send({ messageId: 99, cardIndex: 0, optionId: 'remember' })
      .expect(404);

    expect(listed.body).toEqual([
      {
        id: saved.id,
        kind: 'SUPPLY',
        alias: 'mucarela',
        items: [
          { id: 12, name: 'Queijo mussarela', category: 'Frios', active: true },
        ],
      },
    ]);
  });

  it('perguntas salvas: fixa (201), roda (201), rótulo longo 400, id alheio 404', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const mine = repository.seed({ userId: SESSIONS.admin.id });
    const origin = await seedToolAnswer(
      repository,
      mine.id,
      'get_stock_status',
      { busca: 'queijo prato', filtro: 'todos' },
    );
    const stock = await seedToolAnswer(
      repository,
      mine.id,
      'get_stock_status',
      { filtro: 'todos' },
    );
    app = await startApp({ repository });
    const post = (path: string, body: object) =>
      call(app, 'post', path, 'admin').send(body);

    await post('/assistant/shortcuts', {
      messageId: origin,
      cardIndex: 0,
    }).expect(422);
    await post('/assistant/shortcuts', {
      messageId: stock,
      cardIndex: 0,
      label: 'x'.repeat(41),
    }).expect(400);
    const created = await post('/assistant/shortcuts', {
      messageId: stock,
      cardIndex: 0,
    }).expect(201);
    const id = (created.body as { id: number }).id;
    const ran = await post(`/assistant/shortcuts/${id}/run`, {
      conversationId: mine.id,
    }).expect(201);
    await call(app, 'patch', `/assistant/shortcuts/${id}`, 'admin')
      .send({ label: 'Pão' })
      .expect(200);
    await call(
      app,
      'delete',
      `/assistant/shortcuts/${id + 99}`,
      'admin',
    ).expect(404);

    expect(created.body).toEqual({
      id,
      label: 'Estoque',
      tool: 'get_stock_status',
    });
    expect(ran.body).toMatchObject({
      role: 'ASSISTANT',
      cards: [{ kind: 'stock' }],
    });
  });
});
