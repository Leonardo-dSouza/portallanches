/** No formato do cupom que chegou em 2026-12-30; loja, itens e valores inventados. */
export const RECEIPT = [
  'MERCADO EXEMPLO',
  'CODIGO/DESCRICAO',
  '001 QUEIJO PRATO KG',
  '0,500 X 40,00        20,00',
  '002 PRESUNTO KG',
  '0,500 X 30,00        15,90',
  'TOTAL FINAL R$ 35,90',
].join('\n');

/** O espaçamento do cupom que foi ao assistente em 2026-12-30: o valor vem alinhado longe do "R$". */
export const WIDE_RECEIPT = [
  '      MERCADO EXEMPLO',
  '',
  '30/12/2026 18:20',
  'Seq  : 0',
  '',
  'CODIGO          DESCRICAO',
  '     QT        UNIT          TOTAL',
  '1001            COPO 500ML EXEMPLO',
  'P 50UN          1 UN      10,81         10,81',
  '1002            QUEIJO EXEMPLO',
  'KG              1 KG      25,09         25,09',
  '',
  'TOTAL PRODUTOS R$                      35,90',
  'DESCONTO       R$                       0,00',
  'TOTAL FINAL    R$                      35,90',
].join('\n');
