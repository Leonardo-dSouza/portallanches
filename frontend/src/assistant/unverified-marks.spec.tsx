import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { markUnverified, UNVERIFIED_TITLE } from './unverified-marks';

function show(text: string, values: string[]) {
  const { container } = render(<p>{markUnverified(text, values)}</p>);
  return container.querySelector('p');
}

describe('markUnverified', () => {
  it('envolve só o valor, com o aviso no título', () => {
    const paragraph = show('Total R$ 7.183,50.', ['R$ 7.183,50']);

    const mark = screen.getByTitle(UNVERIFIED_TITLE);
    expect(mark.tagName).toBe('MARK');
    expect(mark.textContent).toBe('⚠ R$ 7.183,50');
    expect(paragraph?.textContent).toBe('Total ⚠ R$ 7.183,50.');
  });

  it('cada ocorrência é marcada; número dentro de outro número não', () => {
    show('Peça 40 pães (140 no mês), 40 para sexta. Sobra 40,5.', ['40']);

    expect(screen.getAllByTitle(UNVERIFIED_TITLE)).toHaveLength(2);
  });

  it('sem valores, o texto volta igual', () => {
    expect(markUnverified('Oi.', [])).toEqual(['Oi.']);
  });

  it('valor com caractere especial de expressão regular não quebra', () => {
    show('Foi (R$ 1,00)+ ontem.', ['(R$ 1,00)+']);

    expect(screen.getByTitle(UNVERIFIED_TITLE).textContent).toBe(
      '⚠ (R$ 1,00)+',
    );
  });
});
