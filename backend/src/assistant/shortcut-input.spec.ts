import { BadRequestException } from '@nestjs/common';
import {
  parseShortcutBody,
  parseShortcutLabel,
  parseShortcutRun,
} from './shortcut-input.js';

describe('entrada das perguntas salvas', () => {
  it('fixar: mensagem e cartão, rótulo opcional e aparado', () => {
    expect(parseShortcutBody({ messageId: 42, cardIndex: 0 })).toEqual({
      messageId: 42,
      cardIndex: 0,
    });
    expect(
      parseShortcutBody({ messageId: 42, cardIndex: 1, label: ' Cocas ' }),
    ).toEqual({ messageId: 42, cardIndex: 1, label: 'Cocas' });
  });

  it('rótulo com 41 letras: 400 dizendo o tamanho', () => {
    const label = 'x'.repeat(41);

    expect(() => parseShortcutLabel({ label })).toThrow(BadRequestException);
    expect(() => parseShortcutLabel({ label })).toThrow('41 caracteres');
    expect(parseShortcutLabel({ label: 'x'.repeat(40) })).toHaveLength(40);
  });

  it('rodar: conversa obrigatória', () => {
    expect(parseShortcutRun({ conversationId: 3 })).toEqual({
      conversationId: 3,
    });
    expect(() => parseShortcutRun({})).toThrow('conversationId');
  });
});
