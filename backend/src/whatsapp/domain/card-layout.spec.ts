import { phoneCard } from './card-layout.js';

describe('phoneCard', () => {
  it('título em negrito e uma linha por item, com o nome em destaque', () => {
    const stock =
      'Estoque\nCoca-Cola 2L — 5 un\nIt Guaraná 2L — 5 un — validade 11/02';

    expect(phoneCard(stock)).toBe(
      '*Estoque*\n\n• *Coca-Cola 2L:* 5 un\n• *It Guaraná 2L:* 5 un · validade 11/02',
    );
  });

  it('linha com muitas partes vira bloco, uma parte por linha', () => {
    const months = [
      'Vendas por mês',
      'dezembro de 2026 — R$ 1.000,00 — 20 pedidos — Dinheiro R$ 400,00, PIX R$ 600,00 — iFood bruto R$ 50,00',
      'Total — R$ 1.000,00 — 20 pedidos',
    ].join('\n');

    expect(phoneCard(months)).toBe(
      [
        '*Vendas por mês*',
        '',
        '*dezembro de 2026*',
        'R$ 1.000,00',
        '20 pedidos',
        'Dinheiro R$ 400,00, PIX R$ 600,00',
        'iFood bruto R$ 50,00',
        '',
        '• *Total:* R$ 1.000,00 · 20 pedidos',
      ].join('\n'),
    );
  });

  it('linha sem partes fica como está', () => {
    expect(phoneCard('Estoque\nDeixei de fora: Doce Cocada')).toBe(
      '*Estoque*\n\nDeixei de fora: Doce Cocada',
    );
  });

  it('asterisco no nome não quebra o negrito', () => {
    expect(phoneCard('Estoque\nPão * novo* — 3 un')).toBe(
      '*Estoque*\n\n• *Pão  novo:* 3 un',
    );
  });

  it('só o título: sem linha em branco sobrando', () => {
    expect(phoneCard('Não achei "x"')).toBe('*Não achei "x"*');
  });
});
