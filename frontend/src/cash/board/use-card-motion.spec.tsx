import { render } from '@testing-library/react';
import { useRef } from 'react';
import { FakeMediaQueryList } from '../../test-support/fake-media-query';
import { useCardMotion } from './use-card-motion';

let height = 100;
let width = 200;
const animate = vi.fn();

function Column({ ids }: { ids: number[] }) {
  const grid = useRef<HTMLDivElement>(null);
  useCardMotion(grid);
  return (
    <div ref={grid}>
      {ids.map((id) => (
        <article key={id} id={`card-${id}`} />
      ))}
    </div>
  );
}

/** Quem animou e de onde saiu (`undefined` = entrou agora). */
const moves = () =>
  animate.mock.contexts.map((card, i) => [
    (card as HTMLElement).id,
    (animate.mock.calls[i][0] as { transform: string[] }).transform[0],
  ]);

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => new FakeMediaQueryList(query, reduce),
  );
}

beforeEach(() => {
  [width, height] = [200, 100];
  animate.mockClear();
  stubReducedMotion(false);
  Object.defineProperties(HTMLElement.prototype, {
    animate: { configurable: true, value: animate },
    // Uma coluna de cartões iguais: o jsdom não calcula posição.
    offsetTop: {
      configurable: true,
      get(this: HTMLElement) {
        const index = [...(this.parentElement?.children ?? [])].indexOf(this);
        return this.id ? index * height : 0;
      },
    },
    offsetWidth: { configurable: true, get: () => width },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const name of ['animate', 'offsetTop', 'offsetWidth'])
    Reflect.deleteProperty(HTMLElement.prototype, name);
});

describe('useCardMotion', () => {
  it('ao abrir o Quadro nada se mexe', () => {
    render(<Column ids={[1, 2]} />);
    expect(moves()).toEqual([]);
  });

  it('um pedido sai: os de baixo deslizam do lugar antigo; os de cima não', () => {
    const { rerender } = render(<Column ids={[1, 2, 3]} />);
    rerender(<Column ids={[1, 3]} />);
    expect(moves()).toEqual([['card-3', 'translate(0px, 100px)']]);
  });

  it('o pedido novo entra suave', () => {
    const { rerender } = render(<Column ids={[1]} />);
    rerender(<Column ids={[1, 2]} />);
    expect(moves()).toEqual([['card-2', 'translateY(8px)']]);
  });

  it('os mesmos pedidos com outra altura: ninguém desliza', () => {
    const { rerender } = render(<Column ids={[1, 2]} />);
    height = 130;
    rerender(<Column ids={[1, 2]} />);
    expect(moves()).toEqual([]);
  });

  it('a coluna mudou de largura: ninguém desliza', () => {
    const { rerender } = render(<Column ids={[1, 2, 3]} />);
    width = 400;
    rerender(<Column ids={[1, 3]} />);
    expect(moves()).toEqual([]);
  });

  it('com menos movimento no sistema, a troca é na hora', () => {
    stubReducedMotion(true);
    const { rerender } = render(<Column ids={[1, 2, 3]} />);
    rerender(<Column ids={[1, 3]} />);
    expect(moves()).toEqual([]);
  });
});
