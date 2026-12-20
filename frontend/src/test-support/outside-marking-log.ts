import type { ItemDiscount, OutsideMarks } from '../purchases/outside-items';

/** O que a janela mandou a quem marca: as marcas e os avisos, na ordem. */
export class OutsideMarkingLog {
  marks: OutsideMarks[] = [];
  problems: (string | null)[] = [];

  get lastDiscounts(): ItemDiscount[] {
    return this.marks.at(-1)?.itemDiscounts ?? [];
  }
}
