import { renderHook } from '@testing-library/react';
import { useStepLock } from './use-step-lock';

/** Um relógio que só anda quando o teste manda. */
class FakeClock {
  time = 1_000_000;
  readonly now = () => this.time;
}

function renderLock() {
  const clock = new FakeClock();
  const { result } = renderHook(() => useStepLock(600, clock.now));
  return { clock, lock: result.current };
}

describe('useStepLock', () => {
  it('começa livre; depois de travar, solta em 0,6 s', () => {
    const { clock, lock } = renderLock();
    expect(lock.isLocked()).toBe(false);
    lock.hold();
    clock.time += 599;
    expect(lock.isLocked()).toBe(true);
    clock.time += 1;
    expect(lock.isLocked()).toBe(false);
  });

  it('o relógio do PC voltando no tempo não deixa a trava presa', () => {
    const { clock, lock } = renderLock();
    lock.hold();
    clock.time -= 3_600_000;
    expect(lock.isLocked()).toBe(false);
  });
});
