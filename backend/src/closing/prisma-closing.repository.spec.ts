import {
  FakePrismaForNightRows,
  NIGHT_METHODS,
} from '../report/night-rows.fixture.js';
import { PrismaClosingRepository } from './prisma-closing.repository.js';

describe('PrismaClosingRepository.findDrawerCountContext', () => {
  it('conta as formas ativas e as que tiveram movimento, nunca fiado nem iFood (card 7)', async () => {
    const fake = new FakePrismaForNightRows();
    const repo = new PrismaClosingRepository(fake.asClient());

    const context = await repo.findDrawerCountContext(12);

    expect(context.toCount).toEqual([
      { paymentMethodId: 1, name: 'Dinheiro', isCash: true },
      { paymentMethodId: 2, name: 'Pix', isCash: false },
      { paymentMethodId: 3, name: 'Cheque', isCash: false },
    ]);
    expect(context.knownMethods).toEqual(NIGHT_METHODS);
  });
});
