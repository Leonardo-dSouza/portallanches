import { cancelBody } from './cancel-body';

describe('cancelBody', () => {
  it('leva só o motivo quando o caixa não digitou a senha', () => {
    expect(cancelBody('Cliente desistiu')).toEqual({
      reason: 'Cliente desistiu',
    });
  });

  it('leva a senha do admin quando o caixa digitou', () => {
    expect(cancelBody('Errado', 'senha')).toEqual({
      reason: 'Errado',
      managerPassword: 'senha',
    });
  });
});
