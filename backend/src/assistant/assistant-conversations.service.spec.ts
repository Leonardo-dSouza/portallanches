import { NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';

const OWNER: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
const OTHER: SessionUser = { id: 3, name: 'outro admin', role: 'ADMIN' };
const NOW = new Date('2026-12-11T22:00:00.000Z');
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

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
});
