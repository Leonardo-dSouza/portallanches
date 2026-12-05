import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import {
  ADMIN,
  CAIXA,
  FakeClosingLookup,
  FakeExpenseRepository,
  FakeExpenseTypeRepository,
  buildInvoiceReader,
} from './expense-fakes.fixture.js';
import type { ExpenseRecord } from './expense-repository.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseService } from './expense.service.js';
import { ExpensesController } from './expenses.controller.js';

function build() {
  const repo = new FakeExpenseRepository();
  const closings = new FakeClosingLookup();
  const types = new ExpenseTypeService(new FakeExpenseTypeRepository());
  const reader = buildInvoiceReader(repo, new FakeNfcePageSource());
  const service = new ExpenseService(repo, closings, types, reader);
  const controller = new ExpensesController(service);
  return { service, controller, repo, closings };
}

describe('Gastos com itens digitados (sem nota)', () => {
  it('recusa enterStock em insumo com deductOnSale = false citando o nome', async () => {
    const { service } = build();
    await expect(
      service.create(CAIXA, {
        expenseTypeId: 1,
        amount: '30.00',
        items: [{ supplyId: 20, typedAmount: 2, enterStock: true }],
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'Insumo "Tomate" não controla estoque: esperado insumo com controla estoque ligado para entrar no estoque',
      ),
    );
  });

  it('cria um lote por linha com enterStock, validade e unitCost = amount ÷ quantity, e quita oversale', async () => {
    const { service, repo } = build();
    repo.oversales.push({ supplyId: 10, quantity: '4' });

    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '160.20',
      items: [
        {
          supplyId: 10,
          typedAmount: 48,
          expiresOn: '2026-12-10',
          enterStock: true,
        },
        {
          supplyId: 11,
          typedAmount: 40,
          expiresOn: '2026-12-11',
          enterStock: true,
        },
        {
          supplyId: 12,
          typedAmount: 3,
          packageName: 'caixa',
          enterStock: false,
        },
      ],
    });

    expect(created.priceReview).toBe(false);
    expect(created.items).toHaveLength(3);
    expect(created.items.map((i) => i.amount)).toEqual([
      '69.60',
      '57.60',
      '33.00',
    ]);
    // 2 linhas com enterStock = 2 lotes; o 3º item tem enterStock = false (sem lote).
    expect(repo.lots).toHaveLength(2);
    expect(repo.lots[0]).toMatchObject({
      supplyId: 10,
      expenseItemId: created.items[0].id,
      quantity: '48',
      remaining: '44',
      expiresOn: '2026-12-10',
      unitCost: '1.45',
    });
    expect(repo.oversales).toEqual([]);
  });

  it('duas linhas do mesmo insumo com validades diferentes geram dois lotes distintos', async () => {
    const { service, repo } = build();

    const created = await service.create(ADMIN, {
      expenseTypeId: 1,
      amount: '100.00',
      items: [
        {
          supplyId: 10,
          typedAmount: 20,
          expiresOn: '2026-12-10',
          enterStock: true,
          amount: '50.00',
        },
        {
          supplyId: 10,
          typedAmount: 20,
          expiresOn: '2026-12-15',
          enterStock: true,
          amount: '50.00',
        },
      ],
    });

    expect(repo.lots).toHaveLength(2);
    expect(repo.lots[0]).toMatchObject({
      expenseItemId: created.items[0].id,
      expiresOn: '2026-12-10',
    });
    expect(repo.lots[1]).toMatchObject({
      expenseItemId: created.items[1].id,
      expiresOn: '2026-12-15',
    });
  });

  it('edita gasto cujo insumo já entrou no estoque e depois foi desativado ou deixou de controlar estoque (achado 7)', async () => {
    const { service, repo } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '100.00',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: true }],
    });
    const pao = repo.supplies.find((s) => s.id === 10)!;
    pao.active = false;
    pao.deductOnSale = false;

    const edited = await service.replace(ADMIN, created.id, {
      expenseTypeId: 1,
      amount: '100.00',
      description: 'Padeiro',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true, amount: '100.00' },
      ],
    });
    expect(edited.description).toBe('Padeiro');

    await expect(
      service.replace(ADMIN, created.id, {
        expenseTypeId: 1,
        amount: '130.00',
        items: [
          { supplyId: 10, typedAmount: 48, enterStock: true },
          { supplyId: 10, typedAmount: 12, enterStock: false },
        ],
      }),
    ).rejects.toThrow(/inativo/);
  });

  it('bloqueia edição de quantidade, insumo ou enterStock de item que já entrou, mas deixa admin mudar o amount', async () => {
    const { service, repo } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '100.00',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: true }],
    });

    await expect(
      service.replace(ADMIN, created.id, {
        expenseTypeId: 1,
        amount: '100.00',
        items: [{ supplyId: 10, typedAmount: 40, enterStock: true }],
      }),
    ).rejects.toThrow(
      new ConflictException(
        'Item "Pão de Hambúrguer" já entrou no estoque: cancele o gasto ou ajuste no Estoque',
      ),
    );

    await expect(
      service.replace(ADMIN, created.id, {
        expenseTypeId: 1,
        amount: '100.00',
        items: [{ supplyId: 10, typedAmount: 48, enterStock: false }],
      }),
    ).rejects.toThrow(ConflictException);

    const updated = await service.replace(ADMIN, created.id, {
      expenseTypeId: 1,
      amount: '72.00',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true, amount: '72.00' },
      ],
    });

    expect(updated.items[0].amount).toBe('72.00');
    expect(updated.priceReview).toBe(false);
    // Não criou segundo lote; atualizou o unitCost do lote existente.
    expect(repo.lots).toHaveLength(1);
    expect(repo.lots[0].unitCost).toBe('1.5');
  });

  it('cancelar estorna apenas o saldo restante dos lotes do gasto; restaurar devolve ao mesmo lote', async () => {
    const { service, repo } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '69.60',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: true }],
    });
    // Simula venda parcial de 10 unidades antes do cancelamento: sobram 38.
    repo.lots[0].remaining = '38';

    await service.cancel(CAIXA, created.id);

    expect(repo.lots[0].remaining).toBe('0');
    expect(repo.lots[0].reversedAt).not.toBeNull();
    expect(repo.movements.at(-1)).toMatchObject({
      lotId: repo.lots[0].id,
      kind: 'REVERSAL',
      quantity: '-38',
    });

    // Revisão de 2026-12-02: antes o gasto voltava e o estoque ficava 38 a menos.
    await service.restore(ADMIN, created.id);
    expect(repo.lots).toHaveLength(1);
    expect(repo.lots[0].remaining).toBe('38');
    expect(repo.lots[0].reversedAt).toBeNull();
    expect(repo.movements.at(-1)).toMatchObject({
      lotId: repo.lots[0].id,
      kind: 'ENTRY',
      quantity: '38',
      createdById: ADMIN.id,
    });
  });

  it('restaurar não devolve o lote estornado antes, fora daquele cancelamento', async () => {
    const { service, repo } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '69.60',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: true }],
    });
    repo.lots[0].remaining = '0';
    repo.lots[0].reversedAt = new Date('2026-11-01T12:00:00Z');

    await service.cancel(CAIXA, created.id);
    await service.restore(ADMIN, created.id);

    expect(repo.lots[0].remaining).toBe('0');
    expect(repo.lots[0].reversedAt).not.toBeNull();
  });

  it('GET de gastos como CAIXA omite amount dos itens e priceReview; ADMIN vê tudo', async () => {
    const { controller } = build();
    await controller.create(ADMIN, {
      expenseTypeId: 1,
      amount: '100.00',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true, amount: '80.00' },
      ],
    });

    const caixaList = await controller.listFor(CAIXA);
    expect('priceReview' in caixaList[0]).toBe(false);
    expect('amount' in caixaList[0].items[0]).toBe(false);

    const [adminView] = (await controller.listFor(ADMIN)) as ExpenseRecord[];
    expect(adminView.priceReview).toBe(true);
    expect(adminView.items[0].amount).toBe('80.00');
  });

  it('CAIXA enviando amount no item tem o campo ignorado e usa cálculo automático', async () => {
    const { controller } = build();
    const created = await controller.create(CAIXA, {
      expenseTypeId: 1,
      amount: '69.60',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true, amount: '1.00' },
      ],
    });

    expect('priceReview' in created).toBe(false);
    expect('amount' in created.items[0]).toBe(false);
    const [adminView] = (await controller.listFor(ADMIN)) as ExpenseRecord[];
    expect(adminView.items[0].amount).toBe('69.60');
  });

  it('eventos CREATED e EDITED resumem os itens do gasto', async () => {
    const { service } = build();
    const created = await service.create(ADMIN, {
      expenseTypeId: 1,
      amount: '69.60',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: true }],
    });
    await service.replace(ADMIN, created.id, {
      expenseTypeId: 1,
      amount: '72.00',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true, amount: '72.00' },
      ],
    });

    const events = await service.listEvents(created.id);
    expect(events[0].details).toMatchObject({
      kind: 'CREATED',
      expense: {
        items: [
          {
            supplyName: 'Pão de Hambúrguer',
            typedAmount: '48',
            packageName: null,
            enterStock: true,
            amount: '69.60',
          },
        ],
      },
    });
    expect(events[1].details).toMatchObject({
      kind: 'EDITED',
      before: { items: [{ amount: '69.60' }] },
      after: { items: [{ amount: '72.00' }] },
    });
  });
  it('editar sem mandar items mantém os itens e o lote (só a observação muda)', async () => {
    const { service, repo } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '160.20',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: true },
        { supplyId: 11, typedAmount: 40, enterStock: false },
      ],
    });

    const updated = await service.replace(CAIXA, created.id, {
      expenseTypeId: 1,
      amount: '160.20',
      description: 'padeiro',
    });

    expect(updated.items.map((i) => i.supplyId)).toEqual([10, 11]);
    expect(updated.description).toBe('padeiro');
    expect(repo.lots).toHaveLength(1);
  });

  it('CAIXA editando o gasto mantém o valor que o admin corrigiu nas linhas iguais', async () => {
    const { service } = build();
    const created = await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '160.20',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: false },
        { supplyId: 11, typedAmount: 40, enterStock: false },
      ],
    });
    await service.replace(ADMIN, created.id, {
      expenseTypeId: 1,
      amount: '160.20',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: false, amount: '72.00' },
        { supplyId: 11, typedAmount: 40, enterStock: false, amount: '88.20' },
      ],
    });
    // Gasto mais novo com outro preço: recalcular daria 48 × 1,25 = 60,00 na 1ª linha.
    await service.create(CAIXA, {
      expenseTypeId: 1,
      amount: '60.00',
      items: [{ supplyId: 10, typedAmount: 48, enterStock: false }],
    });

    const updated = await service.replace(CAIXA, created.id, {
      expenseTypeId: 1,
      amount: '160.20',
      items: [
        { supplyId: 10, typedAmount: 48, enterStock: false },
        { supplyId: 11, typedAmount: 40, enterStock: false },
      ],
    });

    expect(updated.items.map((i) => i.amount)).toEqual(['72.00', '88.20']);
    expect(updated.priceReview).toBe(false);
  });
});
