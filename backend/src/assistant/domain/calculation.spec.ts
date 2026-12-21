import { ToolInputError } from '../contracts/tool-input-error.js';
import { calculate, type CalcInput } from './calculation.js';

const term = (rotulo: string, valor: string, sinal: '+' | '-' = '+') => ({
  rotulo,
  valor,
  sinal,
});

const reais = (
  operacao: CalcInput['operacao'],
  ...parcelas: CalcInput['parcelas']
): CalcInput => ({ operacao, unidade: 'reais', parcelas });

describe('calculate', () => {
  it('soma com sinal: outubro + novembro − gastos', () => {
    const output = calculate(
      reais(
        'soma',
        term('outubro', '4943.40'),
        term('novembro', '5340.10'),
        term('gastos de novembro', '3100.00', '-'),
      ),
    );
    expect(output).toMatchObject({
      operation: 'soma',
      unit: 'reais',
      result: '7183.50',
      expression: 'R$ 4.943,40 + R$ 5.340,10 − R$ 3.100,00 = R$ 7.183,50',
    });
  });

  it('subtração: o primeiro menos os outros', () => {
    const output = calculate(
      reais('subtracao', term('a', '100'), term('b', '30'), term('c', '20')),
    );
    expect(output.result).toBe('50.00');
    expect(output.expression).toBe(
      'R$ 100,00 − R$ 30,00 − R$ 20,00 = R$ 50,00',
    );
  });

  it('média arredonda ao centavo, meio para cima', () => {
    const output = calculate(
      reais('media', term('a', '0.01'), term('b', '0.02')),
    );
    expect(output.result).toBe('0.02');
    expect(output.expression).toBe('(R$ 0,01 + R$ 0,02) ÷ 2 = R$ 0,02');
  });

  it('percentual: a de b, terminando em %', () => {
    const output = calculate(
      reais(
        'percentual',
        term('gastos', '469.00'),
        term('faturamento', '2000'),
      ),
    );
    expect(output.result).toBe('23.45');
    expect(output.expression).toBe('R$ 469,00 ÷ R$ 2.000,00 × 100 = 23,45%');
  });

  it('razão em quantidade: números sem R$', () => {
    const output = calculate({
      operacao: 'razao',
      unidade: 'quantidade',
      parcelas: [term('pães', '45.5'), term('noites', '7')],
    });
    expect(output.result).toBe('6.50');
    expect(output.expression).toBe('45,5 ÷ 7 = 6,5');
  });

  it('divisor zero é erro com a parcela e o valor', () => {
    const run = () =>
      calculate(reais('razao', term('vendas', '10'), term('pedidos', '0')));
    expect(run).toThrow(ToolInputError);
    expect(run).toThrow('"pedidos" (0)');
  });

  it('percentual e razão pedem 2 parcelas', () => {
    const run = () =>
      calculate(
        reais('percentual', term('a', '1'), term('b', '2'), term('c', '3')),
      );
    expect(run).toThrow('percentual pede 2 parcelas');
  });
});
