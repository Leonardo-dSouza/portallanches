import { NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import type { RunStepRecord } from './contracts/assistant-run.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';

const OWNER: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
const OTHER: SessionUser = { id: 3, name: 'outro admin', role: 'ADMIN' };
const NOW = new Date('2026-12-11T22:00:00.000Z');
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60 * 1000);

function build() {
  const repository = new FakeAssistantRepository(() => NOW);
  const service = new AssistantConversationsService(repository, () => NOW);
  return { repository, service };
}

describe('AssistantConversationsService', () => {
  it('lista só as conversas do próprio usuário', async () => {
    const { repository, service } = build();
    const mine = repository.seed({ userId: OWNER.id, title: 'pão' });
    repository.seed({ userId: OTHER.id, title: 'alheia' });

    const list = await service.list(OWNER);

    expect(list.map((item) => item.id)).toEqual([mine.id]);
  });

  it('criar abre conversa nova sem título e apaga as próprias paradas há mais de 90 dias', async () => {
    const { repository, service } = build();
    const stale = repository.seed({
      userId: OWNER.id,
      lastMessageAt: daysAgo(91),
    });
    const recent = repository.seed({
      userId: OWNER.id,
      lastMessageAt: daysAgo(89),
    });
    const othersStale = repository.seed({
      userId: OTHER.id,
      lastMessageAt: daysAgo(200),
    });

    const created = await service.create(OWNER);

    const ids = repository.conversationIds();
    expect(ids).toContain(created.id);
    expect(ids).toContain(recent.id);
    expect(ids).toContain(othersStale.id);
    expect(ids).not.toContain(stale.id);
    expect((await service.read(OWNER, created.id)).title).toBeNull();
  });

  it('criar sem canal grava TAB', async () => {
    const { service } = build();

    const created = await service.create(OWNER);

    expect((await service.read(OWNER, created.id)).channel).toBe('TAB');
  });

  it('currentFor reusa a conversa do canal com mensagem há 5h59', async () => {
    const { repository, service } = build();
    const recent = repository.seed({
      userId: OWNER.id,
      channel: 'WHATSAPP',
      lastMessageAt: minutesAgo(359),
    });

    expect(await service.currentFor(OWNER, 'WHATSAPP')).toBe(recent.id);
  });

  it('currentFor abre outra depois de 6 h, no mesmo canal', async () => {
    const { repository, service } = build();
    const old = repository.seed({
      userId: OWNER.id,
      channel: 'WHATSAPP',
      lastMessageAt: minutesAgo(361),
    });

    const id = await service.currentFor(OWNER, 'WHATSAPP');

    expect(id).not.toBe(old.id);
    expect((await service.read(OWNER, id)).channel).toBe('WHATSAPP');
  });

  it('currentFor ignora a conversa da aba e a de outro usuário, mesmo recentes', async () => {
    const { repository, service } = build();
    const tab = repository.seed({ userId: OWNER.id, channel: 'TAB' });
    const others = repository.seed({ userId: OTHER.id, channel: 'WHATSAPP' });

    const id = await service.currentFor(OWNER, 'WHATSAPP');

    expect([tab.id, others.id]).not.toContain(id);
  });

  it('ler devolve as mensagens em ordem', async () => {
    const { repository, service } = build();
    const conversation = repository.seed({ userId: OWNER.id });
    repository.addMessage(conversation.id, 'USER', 'quantos pães?');
    repository.addMessage(conversation.id, 'ASSISTANT', '42 por dia');

    const detail = await service.read(OWNER, conversation.id);

    expect(detail.messages.map((message) => message.content)).toEqual([
      'quantos pães?',
      '42 por dia',
    ]);
  });

  it('conversa de outro usuário ou inexistente: 404 com o id', async () => {
    const { repository, service } = build();
    const others = repository.seed({ userId: OTHER.id });

    await expect(service.read(OWNER, others.id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.read(OWNER, 999)).rejects.toThrow('Conversa 999');
  });

  it('apagar só a própria; a de outro usuário dá 404 e continua lá', async () => {
    const { repository, service } = build();
    const mine = repository.seed({ userId: OWNER.id });
    const others = repository.seed({ userId: OTHER.id });

    await service.remove(OWNER, mine.id);

    await expect(service.remove(OWNER, others.id)).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.conversationIds()).toEqual([others.id]);
  });

  it('criar também apaga os passos do rastro de execuções com mais de 90 dias (de todos)', async () => {
    const { repository, service } = build();
    const old = repository.seedRun({
      userId: OTHER.id,
      startedAt: daysAgo(91),
    });
    const recent = repository.seedRun({
      userId: OWNER.id,
      startedAt: daysAgo(89),
    });
    await repository.addSteps(old.id, [toolStep(0)]);
    await repository.addSteps(recent.id, [toolStep(0)]);

    await service.create(OWNER);

    expect(repository.steps.has(old.id)).toBe(false);
    expect(repository.steps.get(recent.id)).toHaveLength(1);
  });

  it('rastro: execução e passos na ordem; mensagem sem execução vem vazia', async () => {
    const { repository, service } = build();
    const conversation = repository.seed({ userId: OWNER.id });
    const run = repository.seedRun({
      userId: OWNER.id,
      conversationId: conversation.id,
    });
    await repository.addSteps(run.id, [toolStep(1), modelStep(0)]);
    const answer = repository.addMessage(conversation.id, 'ASSISTANT', 'ok', {
      runId: run.id,
    });
    const question = repository.addMessage(conversation.id, 'USER', 'oi');

    const trace = await service.trace(OWNER, answer);
    const empty = await service.trace(OWNER, question);

    expect(trace.run).toMatchObject({
      model: 'fake-model',
      status: 'COMPLETED',
    });
    expect(trace.steps.map((step) => [step.index, step.kind])).toEqual([
      [0, 'MODEL'],
      [1, 'TOOL'],
    ]);
    expect(empty).toEqual({ run: null, steps: [] });
  });

  it('rastro de mensagem de outro usuário ou inexistente: 404 com o id', async () => {
    const { repository, service } = build();
    const others = repository.seed({ userId: OTHER.id });
    const alien = repository.addMessage(others.id, 'ASSISTANT', 'deles');

    await expect(service.trace(OWNER, alien)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.trace(OWNER, 999)).rejects.toThrow(
      'Mensagem 999 não encontrada',
    );
  });
});

function modelStep(index: number): RunStepRecord {
  return {
    index,
    kind: 'MODEL',
    tool: null,
    input: null,
    output: null,
    outcome: null,
    durationMs: 800,
    inputTokens: 1000,
    outputTokens: 50,
    cachedTokens: 0,
  };
}

function toolStep(index: number): RunStepRecord {
  return {
    ...modelStep(index),
    kind: 'TOOL',
    tool: 'get_fiado_totals',
    input: {},
    output: { clientes: 2 },
    outcome: 'ok',
    inputTokens: 0,
    outputTokens: 0,
  };
}
