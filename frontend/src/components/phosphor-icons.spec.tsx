import { render } from '@testing-library/react';
import * as icons from './phosphor-icons';

describe('phosphor-icons', () => {
  it.each(Object.entries(icons))(
    '%s desenha com a cor do texto e some do leitor de tela',
    (_name, Icon) => {
      const { container } = render(<Icon aria-hidden />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('fill', 'currentColor');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg?.querySelector('path')).toHaveAttribute('d');
    },
  );
});
