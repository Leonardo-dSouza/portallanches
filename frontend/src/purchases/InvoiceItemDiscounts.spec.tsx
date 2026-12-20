import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { couponInvoiceView } from '../test-support/invoice-fixture';
import { OutsideMarkingLog } from '../test-support/outside-marking-log';
import { OutsideMarkingHarness } from '../test-support/OutsideMarkingHarness';

const field = (description: string) =>
  screen.getByLabelText(`Desconto de ${description}`);

async function typeDiscount(description: string, text: string) {
  const input = field(description);
  await userEvent.clear(input);
  await userEvent.type(input, text);
}

function renderCoupon(log = new OutsideMarkingLog(), discount?: string) {
  const invoice = couponInvoiceView();
  render(
    <OutsideMarkingHarness
      invoice={discount ? { ...invoice, discount } : invoice}
      log={log}
    />,
  );
  return log;
}

describe('Nota em edição com desconto por item (2026-12-19)', () => {
  it('digitar 2,16 na Coca manda o desconto do item e a linha mostra o riscado', async () => {
    const log = renderCoupon();

    await typeDiscount('REF PET 1L COLA', '2,16');

    expect(log.lastDiscounts).toContainEqual({ position: 2, discount: '2.16' });
    expect(
      screen.getByLabelText('R$ 6,79, sem desconto R$ 7,15'),
    ).toBeInTheDocument();
  });

  it('com 3 dos 4 descontos avisa quanto falta, sem travar', async () => {
    const log = renderCoupon();

    await typeDiscount('AGUA TONICA LATA 350ML', '2,40');
    await typeDiscount('REF PET 1L COLA', '2,16');
    await typeDiscount('AGUA MINERAL 500ML', '2,40');

    expect(
      screen.getByText('Faltam R$ 2,40 para fechar o desconto da nota'),
    ).toBeInTheDocument();
    expect(log.problems.filter(Boolean)).toEqual([]);
  });

  it('soma acima do desconto da nota mostra o erro e trava quem marca', async () => {
    const log = renderCoupon();

    await typeDiscount('AGUA TONICA LATA 350ML', '2,40');
    await typeDiscount('REF PET 1L COLA', '2,16');
    await typeDiscount('AGUA MINERAL 500ML', '2,40');
    await typeDiscount('COPO DESCARTAVEL 200ML CX', '3,04');

    const message =
      'Soma dos descontos (R$ 10,00) maior que o desconto da nota (R$ 9,36)';
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(log.problems.at(-1)).toBe(message);
  });

  it('marcar Fora o item com desconto some com o campo e manda 0 para ele', async () => {
    const log = renderCoupon();
    await typeDiscount('GRANOLA TRADICIONAL 1KG', '1,00');
    expect(log.lastDiscounts).toContainEqual({ position: 3, discount: '1.00' });

    await userEvent.click(
      screen.getByLabelText('Fora da lanchonete: GRANOLA TRADICIONAL 1KG'),
    );

    expect(
      screen.queryByLabelText('Desconto de GRANOLA TRADICIONAL 1KG'),
    ).toBeNull();
    expect(log.marks.at(-1)?.positions).toEqual([3]);
    expect(log.lastDiscounts.find((d) => d.position === 3)).toBeUndefined();
  });

  it('clicar no campo não marca a linha como Fora', async () => {
    const log = renderCoupon();

    await userEvent.click(field('REF PET 1L COLA'));

    expect(
      screen.getByLabelText('Fora da lanchonete: REF PET 1L COLA'),
    ).not.toBeChecked();
    expect(log.marks).toEqual([]);
  });

  it('nota sem desconto não mostra o campo', () => {
    renderCoupon(new OutsideMarkingLog(), '0.00');

    expect(screen.queryByLabelText('Desconto de REF PET 1L COLA')).toBeNull();
  });

  it('o campo manual "Quanto do desconto é da lanchonete" saiu', async () => {
    renderCoupon();
    await userEvent.click(
      screen.getByLabelText('Fora da lanchonete: GRANOLA TRADICIONAL 1KG'),
    );

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).queryByLabelText('Quanto do desconto é da lanchonete'),
    ).toBeNull();
  });
});
