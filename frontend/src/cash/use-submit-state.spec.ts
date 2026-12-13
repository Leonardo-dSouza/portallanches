import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSubmitState } from './use-submit-state';

/** Gravação que só termina quando o teste manda, para ver o meio do envio. */
class PendingSave {
  calls = 0;
  private finish: (() => void) | null = null;

  readonly start = (): Promise<void> => {
    this.calls += 1;
    return new Promise((resolve) => {
      this.finish = resolve;
    });
  };

  resolve(): void {
    this.finish?.();
  }
}

describe('useSubmitState', () => {
  it('fica ocupado durante a gravação e devolve true no fim', async () => {
    const save = new PendingSave();
    const { result } = renderHook(() => useSubmitState());
    let done: Promise<boolean> = Promise.resolve(false);
    act(() => {
      done = result.current.run(save.start);
    });
    expect(result.current.busy).toBe(true);
    await act(async () => save.resolve());
    await expect(done).resolves.toBe(true);
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('ignora o segundo envio enquanto o primeiro não volta (Enter duplo)', async () => {
    const save = new PendingSave();
    const { result } = renderHook(() => useSubmitState());
    let second: Promise<boolean> = Promise.resolve(true);
    act(() => {
      void result.current.run(save.start);
      second = result.current.run(save.start);
    });
    await expect(second).resolves.toBe(false);
    expect(save.calls).toBe(1);
    await act(async () => save.resolve());
  });

  it('na falha mostra a mensagem, chama onFailure e libera a tela', async () => {
    const { result } = renderHook(() => useSubmitState());
    const seen: unknown[] = [];
    let ok = true;
    await act(async () => {
      ok = await result.current.run(
        () => Promise.reject(new Error('Pedido #4 já pago')),
        (failure) => seen.push(failure),
      );
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe('Pedido #4 já pago');
    expect(result.current.busy).toBe(false);
    expect(seen).toHaveLength(1);
  });

  it('setError mostra o erro de validação sem gravar', () => {
    const { result } = renderHook(() => useSubmitState());
    act(() => result.current.setError('Informe o valor'));
    expect(result.current.error).toBe('Informe o valor');
  });
});
