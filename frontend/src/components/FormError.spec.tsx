import { render, screen } from '@testing-library/react';
import { FormError } from './FormError';

describe('FormError', () => {
  it('mostra a mensagem como alerta', () => {
    render(<FormError message="Informe o valor" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Informe o valor');
  });

  it.each([null, undefined, ''])(
    'sem mensagem (%j) não desenha nada',
    (message) => {
      const { container } = render(<FormError message={message} />);
      expect(container).toBeEmptyDOMElement();
    },
  );
});
