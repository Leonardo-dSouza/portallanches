import { UserQueue } from './user-queue.js';

/** Trabalho que só termina quando o teste manda. */
function heldJob(name: string, events: string[]) {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const job = async () => {
    events.push(`${name} começa`);
    await held;
    events.push(`${name} acaba`);
  };
  return { job, release: () => release() };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('UserQueue', () => {
  it('do mesmo usuário, um por vez e na ordem', async () => {
    const queue = new UserQueue();
    const events: string[] = [];
    const first = heldJob('a', events);
    const second = heldJob('b', events);

    queue.add(1, first.job);
    queue.add(1, second.job);
    second.release();
    await settle();
    expect(events).toEqual(['a começa']);

    first.release();
    await settle();
    expect(events).toEqual(['a começa', 'a acaba', 'b começa', 'b acaba']);
  });

  it('usuários diferentes não esperam um pelo outro', async () => {
    const queue = new UserQueue();
    const events: string[] = [];

    queue.add(1, heldJob('a', events).job);
    queue.add(2, heldJob('b', events).job);
    await settle();

    expect(events).toEqual(['a começa', 'b começa']);
  });

  it('um trabalho que falha não trava o seguinte', async () => {
    const queue = new UserQueue();
    const events: string[] = [];

    queue.add(1, () => Promise.reject(new Error('x')));
    queue.add(1, () => {
      throw new Error('y');
    });
    queue.add(1, async () => void events.push('seguiu'));
    await settle();

    expect(events).toEqual(['seguiu']);
  });
});
