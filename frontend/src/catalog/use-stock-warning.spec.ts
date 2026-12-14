import { act, renderHook, waitFor } from '@testing-library/react';
import type { FormEvent } from 'react';
import { describe, expect, it } from 'vitest';
import type { SettingsApi } from '../api/settings-api';
import type { AppSettings } from '../api/types';
import { DEFAULT_APP_SETTINGS } from '../settings/app-settings-context';
import { useStockWarning } from './use-stock-warning';

/** As configurações no servidor: começa com aviso 6 e guarda o que foi gravado. */
class FakeStockSettings implements Pick<
  SettingsApi,
  'readSettings' | 'saveSettings'
> {
  stored: AppSettings = {
    ...structuredClone(DEFAULT_APP_SETTINGS),
    lowStockWarning: 6,
  };
  saves: Partial<AppSettings>[] = [];
  failRead = false;
  async readSettings() {
    if (this.failRead) throw new Error('sem rede');
    return this.stored;
  }
  async saveSettings(input: Partial<AppSettings>) {
    this.saves.push(input);
    return { ...this.stored, ...input };
  }
}

const submitEvent = { preventDefault: () => undefined } as FormEvent;

describe('useStockWarning', () => {
  it('abre com o aviso gravado e grava o número digitado', async () => {
    const settings = new FakeStockSettings();
    const { result } = renderHook(() => useStockWarning(settings));
    await waitFor(() => expect(result.current.typed).toBe('6'));

    act(() => result.current.setTyped('10'));
    await act(() => result.current.submit(submitEvent));
    expect(settings.saves).toEqual([{ lowStockWarning: 10 }]);
    expect(result.current.message).toBe('Aviso de saldo salvo.');
    expect(result.current.busy).toBe(false);
  });

  it('texto que não é número avisa e não grava', async () => {
    const settings = new FakeStockSettings();
    const { result } = renderHook(() => useStockWarning(settings));
    await waitFor(() => expect(result.current.typed).toBe('6'));
    act(() => result.current.setTyped('dez'));
    await act(() => result.current.submit(submitEvent));
    expect(settings.saves).toEqual([]);
    expect(result.current.message).toMatch(/dez/);
  });

  it('falha ao ler vira a mensagem', async () => {
    const settings = new FakeStockSettings();
    settings.failRead = true;
    const { result } = renderHook(() => useStockWarning(settings));
    await waitFor(() => expect(result.current.message).toBe('sem rede'));
  });
});
