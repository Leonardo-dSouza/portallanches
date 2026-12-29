import { fiadoDueText, fiadoRailText } from './fiado-due-text';

describe('aviso do fiado de outras noites', () => {
  it('no singular e no plural', () => {
    expect([1, 2].map(fiadoDueText)).toEqual([
      '1 fiado de outra noite a cobrar',
      '2 fiados de outras noites a cobrar',
    ]);
  });

  it('na faixa: curto, e nada sem fiado', () => {
    expect([0, 1, 2].map(fiadoRailText)).toEqual([
      null,
      '1 fiado a cobrar',
      '2 fiados a cobrar',
    ]);
  });
});
