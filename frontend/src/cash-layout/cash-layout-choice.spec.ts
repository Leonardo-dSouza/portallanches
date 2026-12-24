import {
  readCashLayout,
  writeCashLayout,
  type CashLayoutStorage,
} from './cash-layout-choice';

const KEY = 'portallanches.caixa.layout';

/** `localStorage` em memória; `broken` simula navegador que recusa. */
class MemoryLayoutStorage implements CashLayoutStorage {
  readonly items = new Map<string, string>();
  broken = false;

  getItem(key: string): string | null {
    if (this.broken) throw new Error('armazenamento bloqueado');
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.broken) throw new Error('armazenamento bloqueado');
    this.items.set(key, value);
  }
}

describe('cash-layout-choice', () => {
  it('sem valor ou com valor estranho: o layout antigo', () => {
    const storage = new MemoryLayoutStorage();
    expect(readCashLayout(storage)).toBe('classic');
    storage.items.set(KEY, 'quadro');
    expect(readCashLayout(storage)).toBe('classic');
  });

  it('grava e relê a escolha deste computador', () => {
    const storage = new MemoryLayoutStorage();
    writeCashLayout(storage, 'board');
    expect(storage.items.get(KEY)).toBe('novo');
    expect(readCashLayout(storage)).toBe('board');
    writeCashLayout(storage, 'classic');
    expect(storage.items.get(KEY)).toBe('antigo');
    expect(readCashLayout(storage)).toBe('classic');
  });

  it('navegador que recusa: o layout antigo, sem erro', () => {
    const storage = new MemoryLayoutStorage();
    storage.broken = true;
    expect(() => writeCashLayout(storage, 'board')).not.toThrow();
    expect(readCashLayout(storage)).toBe('classic');
  });
});
