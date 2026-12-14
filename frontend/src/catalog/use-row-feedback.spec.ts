import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useRowFeedback } from './use-row-feedback';

/** A lista atrás do cadastro: conta as recargas. */
class FakeCatalogList {
  reloads = 0;
  reload = () => {
    this.reloads += 1;
  };
}

describe('useRowFeedback', () => {
  it('o erro aparece; gravar certo apaga e recarrega a lista', () => {
    const list = new FakeCatalogList();
    const { result } = renderHook(() => useRowFeedback(list.reload));
    act(() => result.current.context.onError('Nome repetido: "Centro"'));
    expect(result.current.error).toBe('Nome repetido: "Centro"');

    act(() => result.current.context.onSaved());
    expect(result.current.error).toBeNull();
    expect(list.reloads).toBe(1);
  });

  it('clear apaga o aviso sem recarregar', () => {
    const list = new FakeCatalogList();
    const { result } = renderHook(() => useRowFeedback(list.reload));
    act(() => result.current.context.onError('falhou'));
    act(() => result.current.clear());
    expect(result.current.error).toBeNull();
    expect(list.reloads).toBe(0);
  });
});
