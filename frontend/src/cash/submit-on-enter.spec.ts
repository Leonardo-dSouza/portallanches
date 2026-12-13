import type { KeyboardEvent } from 'react';
import { describe, expect, it } from 'vitest';
import { onEnterKey } from './submit-on-enter';

/** Tecla apertada num campo: guarda se o envio do formulário foi barrado. */
class FakeFieldKey {
  prevented = false;
  readonly key: string;
  readonly ctrlKey: boolean;
  constructor(key: string, ctrlKey = false) {
    this.key = key;
    this.ctrlKey = ctrlKey;
  }
  preventDefault() {
    this.prevented = true;
  }
  get event() {
    return this as unknown as KeyboardEvent<HTMLInputElement>;
  }
}

describe('onEnterKey', () => {
  it('Enter faz o próximo passo e não envia o formulário', () => {
    const key = new FakeFieldKey('Enter');
    let steps = 0;
    onEnterKey(key.event, () => (steps += 1));
    expect(steps).toBe(1);
    expect(key.prevented).toBe(true);
  });

  it('Ctrl+Enter e as outras teclas seguem sem mexer', () => {
    let steps = 0;
    for (const key of [
      new FakeFieldKey('Enter', true),
      new FakeFieldKey('a'),
    ]) {
      onEnterKey(key.event, () => (steps += 1));
      expect(key.prevented).toBe(false);
    }
    expect(steps).toBe(0);
  });
});
