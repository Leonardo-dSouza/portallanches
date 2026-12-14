import { describe, expect, it } from 'vitest';
import { catalogRows } from './catalog-tab-rows';

interface Zone {
  name: string;
  active: boolean;
}

const ZONES: Zone[] = [
  { name: 'Vila Nova', active: true },
  { name: 'Centro', active: false },
  { name: 'Bela Vista', active: true },
];
const labelOf = (zone: Zone) => zone.name;
const names = (zones: Zone[]) => zones.map(labelOf);

describe('catalogRows', () => {
  it('sem "Mostrar inativos": só os ativos, de A a Z', () => {
    const rows = catalogRows(ZONES, false, { labelOf });
    expect(names(rows.shown)).toEqual(['Vila Nova', 'Bela Vista']);
    expect(names(rows.visible)).toEqual(['Bela Vista', 'Vila Nova']);
  });

  it('com inativos, o filtro extra e a ordem do cadastro', () => {
    const rows = catalogRows(ZONES, true, {
      labelOf,
      narrow: (list) => list.filter((zone) => zone.name !== 'Vila Nova'),
      order: (list) => [...list].reverse(),
    });
    expect(rows.shown).toHaveLength(3);
    expect(names(rows.visible)).toEqual(['Bela Vista', 'Centro']);
  });
});
