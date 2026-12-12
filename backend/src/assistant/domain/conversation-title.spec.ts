import { conversationTitle, TITLE_MAX_LENGTH } from './conversation-title.js';

describe('conversationTitle', () => {
  it('uma linha só, sem espaços sobrando', () => {
    expect(conversationTitle('  quanto pão\n\npedir   para sexta? ')).toBe(
      'quanto pão pedir para sexta?',
    );
  });

  it('pergunta longa: corta em 60 com reticências', () => {
    const title = conversationTitle('a'.repeat(80));

    expect(title).toHaveLength(TITLE_MAX_LENGTH);
    expect(title.endsWith('…')).toBe(true);
  });
});
