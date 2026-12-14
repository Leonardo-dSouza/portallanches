import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RowContext } from './use-row-action';
import { useNamedEntryEdit } from './use-named-entry-edit';

/** O cadastro atrás da linha: guarda cada gravação. */
class FakeEntrySaver {
  saves: { name: string; active: boolean }[] = [];
  save = async (next: { name: string; active: boolean }) => {
    this.saves.push(next);
  };
}

/** A aba atrás da linha: guarda os avisos. */
class FakeRowContext implements RowContext {
  errors: string[] = [];
  onSaved = () => undefined;
  onError = (message: string) => {
    this.errors.push(message);
  };
}

const GAS = { name: 'Gás', active: true };

describe('useNamedEntryEdit', () => {
  it('grava o nome digitado mantendo a situação', async () => {
    const saver = new FakeEntrySaver();
    const { result } = renderHook(() =>
      useNamedEntryEdit({
        entry: GAS,
        what: 'tipo de gasto',
        context: new FakeRowContext(),
        save: saver.save,
      }),
    );
    act(() => result.current.startEditing());
    act(() => result.current.setText('name', ' Gás de cozinha '));
    await act(() => result.current.save());
    expect(saver.saves).toEqual([{ name: 'Gás de cozinha', active: true }]);
    expect(result.current.editing).toBe(false);
  });

  it('nome vazio avisa com o nome do cadastro e não grava', async () => {
    const saver = new FakeEntrySaver();
    const context = new FakeRowContext();
    const { result } = renderHook(() =>
      useNamedEntryEdit({
        entry: GAS,
        what: 'tipo de gasto',
        context,
        save: saver.save,
      }),
    );
    act(() => result.current.startEditing());
    act(() => result.current.setText('name', ''));
    await act(() => result.current.save());
    expect(context.errors[0]).toMatch(/nome da tipo de gasto/);
    expect(saver.saves).toEqual([]);
  });

  it('desativar grava o nome de agora com a situação invertida', async () => {
    const saver = new FakeEntrySaver();
    const { result } = renderHook(() =>
      useNamedEntryEdit({
        entry: GAS,
        what: 'tipo de gasto',
        context: new FakeRowContext(),
        save: saver.save,
      }),
    );
    await act(async () => result.current.toggleActive());
    expect(saver.saves).toEqual([{ name: 'Gás', active: false }]);
  });
});
