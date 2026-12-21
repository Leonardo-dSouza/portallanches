import { RecentClicks } from './recent-clicks.js';

/** Relógio em ms que o teste avança. */
class FakeMillis {
  value = 1_000_000;
  readonly now = () => this.value;
}

describe('RecentClicks', () => {
  it('mesma chave dentro da janela: a mesma promessa, uma execução só', async () => {
    const clock = new FakeMillis();
    const clicks = new RecentClicks<number>(10_000, clock.now);
    let starts = 0;
    const start = async () => ++starts;

    const first = clicks.once('m1:0:mes-2026-11', start);
    clock.value += 9_999;
    const second = clicks.once('m1:0:mes-2026-11', start);

    expect(second).toBe(first);
    expect(await second).toBe(1);
    expect(starts).toBe(1);
  });

  it('depois da janela, ou com outra chave, roda de novo', async () => {
    const clock = new FakeMillis();
    const clicks = new RecentClicks<number>(10_000, clock.now);
    let starts = 0;
    const start = async () => ++starts;

    await clicks.once('a', start);
    await clicks.once('b', start);
    clock.value += 10_000;
    const later = await clicks.once('a', start);

    expect(later).toBe(3);
  });

  it('promessa recusada é esquecida: o clique seguinte tenta de novo', async () => {
    const clicks = new RecentClicks<number>(10_000, new FakeMillis().now);
    const failing = () => Promise.reject(new Error('banco caiu'));

    await expect(clicks.once('a', failing)).rejects.toThrow('banco caiu');

    await expect(clicks.once('a', async () => 7)).resolves.toBe(7);
  });
});
