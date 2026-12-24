import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useTypingInside } from './use-typing-inside';

function Probe() {
  const { blockRef, typing } = useTypingInside();
  return (
    <>
      <div ref={blockRef}>
        <input aria-label="Rua" />
      </div>
      <button type="button">Fora</button>
      <output>{typing ? 'digitando' : 'fora'}</output>
    </>
  );
}

const shows = (text: string) =>
  waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('useTypingInside', () => {
  it('segue o foco do teclado', async () => {
    render(<Probe />);
    screen.getByLabelText('Rua').focus();
    await shows('digitando');
    screen.getByRole('button').focus();
    await shows('fora');
  });

  it('com o botão do mouse apertado, só muda ao soltar: o clique não perde o alvo', async () => {
    render(<Probe />);
    screen.getByLabelText('Rua').focus();
    await shows('digitando');
    const outside = screen.getByRole('button');
    fireEvent.pointerDown(outside);
    outside.focus();
    await nextTask();
    expect(screen.getByRole('status')).toHaveTextContent('digitando');
    fireEvent.pointerUp(outside);
    await shows('fora');
  });
});
