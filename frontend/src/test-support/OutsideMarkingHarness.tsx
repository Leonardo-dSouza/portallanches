import { useState } from 'react';
import type { InvoiceView } from '../api/invoice-types';
import { InvoiceDialog } from '../purchases/InvoiceDialog';
import type { OutsideMarks } from '../purchases/outside-items';
import type { OutsideMarkingLog } from './outside-marking-log';

/**
 * A janela da nota em edição com quem marca guardando as marcas como o Caixa e Compras guardam
 * (posições e descontos dos itens; null = os gravados).
 */
export function OutsideMarkingHarness({
  invoice,
  log,
}: {
  invoice: InvoiceView;
  log: OutsideMarkingLog;
}) {
  const [marks, setMarks] = useState<OutsideMarks | null>(null);
  return (
    <InvoiceDialog
      invoice={invoice}
      error={null}
      marking={{
        positions: marks?.positions ?? null,
        itemDiscounts: marks?.itemDiscounts ?? null,
        onChange(next) {
          log.marks.push(next);
          setMarks(next);
        },
        onProblemChange(problem) {
          log.problems.push(problem);
        },
      }}
      onClose={() => undefined}
    />
  );
}
