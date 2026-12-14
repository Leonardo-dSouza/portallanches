import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFormText, useRowEdit } from './use-row-edit';
import type { RowContext } from './use-row-action';

/** A aba atrás da linha: conta as gravações e guarda os avisos. */
class FakeRowContext implements RowContext {
  saved = 0;
  errors: string[] = [];
  onSaved = () => {
    this.saved += 1;
  };
  onError = (message: string) => {
    this.errors.push(message);
  };
}

/** Quem grava o texto da linha: guarda o recebido e responde `answer`. */
class FakeTextSaver {
  received: { name: string }[] = [];
  answer = true;
  save = async (text: { name: string }) => {
    this.received.push(text);
    return this.answer;
  };
}

describe('useFormText', () => {
  it('muda um campo e troca todos', () => {
    const { result } = renderHook(() =>
      useFormText(() => ({ name: '', fee: '' })),
    );
    act(() => result.current.setText('fee', '5'));
    expect(result.current.text).toEqual({ name: '', fee: '5' });
    act(() => result.current.replace({ name: 'Centro', fee: '6' }));
    expect(result.current.text).toEqual({ name: 'Centro', fee: '6' });
  });
});

describe('useRowEdit', () => {
  it('Editar enche os campos com o gravado de agora; Salvar certo fecha a edição', async () => {
    let stored = 'Centro';
    const saver = new FakeTextSaver();
    const { result } = renderHook(() =>
      useRowEdit(() => ({ name: stored }), new FakeRowContext(), saver.save),
    );
    stored = 'Centro velho';
    act(() => result.current.row.startEditing());
    expect(result.current.row.text).toEqual({ name: 'Centro velho' });
    expect(result.current.row.editing).toBe(true);

    act(() => result.current.row.setText('name', 'Centro novo'));
    await act(() => result.current.row.save());
    expect(saver.received).toEqual([{ name: 'Centro novo' }]);
    expect(result.current.row.editing).toBe(false);
  });

  it('Salvar que falha deixa a edição aberta; Cancelar fecha', async () => {
    const saver = new FakeTextSaver();
    saver.answer = false;
    const { result } = renderHook(() =>
      useRowEdit(() => ({ name: 'Centro' }), new FakeRowContext(), saver.save),
    );
    act(() => result.current.row.startEditing());
    await act(() => result.current.row.save());
    expect(result.current.row.editing).toBe(true);
    act(() => result.current.row.cancel());
    expect(result.current.row.editing).toBe(false);
  });

  it('run grava sem editar e avisa a aba', async () => {
    const context = new FakeRowContext();
    const { result } = renderHook(() =>
      useRowEdit(
        () => ({ name: 'Centro' }),
        context,
        async () => true,
      ),
    );
    await act(async () => {
      await result.current.run(async () => null);
    });
    expect(context.saved).toBe(1);
  });
});
