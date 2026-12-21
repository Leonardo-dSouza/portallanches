import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ShortcutView } from '../api/assistant-types';
import { ShortcutBar } from './ShortcutBar';

const COCAS: ShortcutView = {
  id: 4,
  label: 'Cocas da semana',
  tool: 'get_product_sales',
};
const PAO: ShortcutView = {
  id: 5,
  label: 'Quanto pedir de pão',
  tool: 'forecast_supply_order',
};

function show(
  shortcuts: ShortcutView[],
  error: string | null = null,
  busy = false,
) {
  const handlers = {
    onRun: vi.fn(),
    onRename: vi.fn(() => Promise.resolve()),
    onRemove: vi.fn(() => Promise.resolve()),
  };
  render(
    <ShortcutBar
      shortcuts={shortcuts}
      error={error}
      busy={busy}
      {...handlers}
    />,
  );
  return { ...handlers, user: userEvent.setup() };
}

describe('ShortcutBar', () => {
  it('sem pergunta salva nem erro, não aparece', () => {
    const { container } = render(
      <ShortcutBar
        shortcuts={[]}
        error={null}
        busy={false}
        onRun={vi.fn()}
        onRename={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('um botão por pergunta salva; clicar roda', async () => {
    const { onRun, user } = show([COCAS, PAO]);

    await user.click(
      screen.getByRole('button', { name: 'Quanto pedir de pão' }),
    );

    expect(onRun).toHaveBeenCalledWith(PAO);
  });

  it('enquanto uma resposta corre, os botões ficam desligados', () => {
    show([COCAS], null, true);

    expect(
      screen.getByRole('button', { name: 'Cocas da semana' }),
    ).toBeDisabled();
  });

  it('editar: renomeia com Enter e apaga', async () => {
    const { onRename, onRemove, user } = show([COCAS, PAO]);

    await user.click(
      screen.getByRole('button', { name: 'Editar perguntas salvas' }),
    );
    const field = screen.getByRole('textbox', {
      name: 'Nome de "Cocas da semana"',
    });
    await user.clear(field);
    await user.type(field, 'Cocas{Enter}');
    await user.click(
      screen.getByRole('button', { name: 'Apagar "Quanto pedir de pão"' }),
    );

    expect(onRename).toHaveBeenCalledWith(4, 'Cocas');
    expect(onRemove).toHaveBeenCalledWith(5);
    expect(field).toHaveAttribute('maxLength', '40');
  });

  it('erro (ex.: limite de 8) aparece no alerta', () => {
    show(
      [COCAS],
      'Já há 8 perguntas salvas: esperado no máximo 8; apague uma antes de fixar outra',
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Já há 8 perguntas salvas',
    );
  });
});
