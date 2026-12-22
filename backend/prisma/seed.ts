import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password-hasher.js';
import { toNeighborhoodKey } from '../src/delivery/neighborhood-key.js';
import { SUPPLY_SEED } from '../src/supplies/seed/supply-seed-list.js';
import { planSupplySeed } from '../src/supplies/seed/supply-seed-plan.js';
import {
  DELIVERY_ZONES,
  EXPENSE_TYPE_NAMES,
  MOTOBOY_RATES,
  PAYMENT_METHODS,
} from './seed-data.js';

const DEFAULT_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:15433/portallanches';

// Data antiga o bastante para valer para qualquer dia de fechamento existente.
const RATES_EFFECTIVE_FROM = new Date('2026-01-01');

async function seedUser(
  prisma: PrismaClient,
  username: string,
  role: Role,
  plainPassword: string,
): Promise<number> {
  const user = await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      name: username,
      username,
      role,
      superAdmin: role === Role.ADMIN,
      passwordHash: hashPassword(plainPassword),
    },
  });
  return user.id;
}

async function seedPaymentMethods(prisma: PrismaClient): Promise<void> {
  for (const [index, method] of PAYMENT_METHODS.entries()) {
    await prisma.paymentMethod.upsert({
      where: { name: method.name },
      update: {},
      create: { ...method, sortOrder: index },
    });
  }
}

async function seedExpenseTypes(prisma: PrismaClient): Promise<void> {
  for (const name of EXPENSE_TYPE_NAMES) {
    const nameKey = toNeighborhoodKey(name);
    await prisma.expenseType.upsert({
      where: { nameKey },
      update: {},
      create: { name, nameKey },
    });
  }
}

async function seedDeliveryZones(prisma: PrismaClient): Promise<void> {
  for (const { neighborhood, fee } of DELIVERY_ZONES) {
    const neighborhoodKey = toNeighborhoodKey(neighborhood);
    await prisma.deliveryZone.upsert({
      where: { neighborhoodKey },
      update: {},
      create: { neighborhood, neighborhoodKey, fee },
    });
  }
}

async function seedMotoboyRates(
  prisma: PrismaClient,
  createdById: number,
): Promise<void> {
  for (const { dayGroup, amount } of MOTOBOY_RATES) {
    const effectiveFrom = RATES_EFFECTIVE_FROM;
    await prisma.motoboyRateSetting.upsert({
      where: { dayGroup_effectiveFrom: { dayGroup, effectiveFrom } },
      update: {},
      create: { dayGroup, amount, effectiveFrom, createdById },
    });
  }
}

const MIN_SEED_PASSWORD_LENGTH = 8;

/**
 * Senha inicial do usuário: a do ambiente, ou a de desenvolvimento. Com
 * `SEED_REQUIRE_PASSWORDS=true` (produção) não há padrão: falta de senha derruba o seed
 * em vez de criar um usuário com senha conhecida ou vazia.
 */
function seedPassword(envName: string, devDefault: string): string {
  const value = process.env[envName];
  if (process.env.SEED_REQUIRE_PASSWORDS !== 'true') return value || devDefault;
  if (value && value.length >= MIN_SEED_PASSWORD_LENGTH) return value;
  throw new Error(
    `${envName} ausente ou curta demais: em produção o seed exige senha explícita com pelo menos ${MIN_SEED_PASSWORD_LENGTH} caracteres`,
  );
}

/**
 * Usuários iniciais só nascem em banco sem administrador. Assim rodar o seed de novo
 * (ou em produção, depois de o admin trocar login e senha) nunca recria `admin/admin123`.
 * Senhas de desenvolvimento; em banco novo de produção defina SEED_*_PASSWORD.
 */
async function seedUsers(prisma: PrismaClient): Promise<number> {
  const existingAdmin = await prisma.user.findFirst({
    where: { role: Role.ADMIN },
    orderBy: { id: 'asc' },
  });
  if (existingAdmin) return existingAdmin.id;
  const adminId = await seedUser(
    prisma,
    'admin',
    Role.ADMIN,
    seedPassword('SEED_ADMIN_PASSWORD', 'admin123'),
  );
  await seedUser(
    prisma,
    'caixa',
    Role.CAIXA,
    seedPassword('SEED_CAIXA_PASSWORD', 'caixa123'),
  );
  return adminId;
}

/**
 * Insumos da anotação de estoque: cria só o que falta (unidade "un", sem baixa na venda,
 * sem custo; o admin ajusta pela tela) e dá seção a quem ainda não tem.
 */
async function seedSupplies(prisma: PrismaClient): Promise<void> {
  const plan = planSupplySeed(
    SUPPLY_SEED,
    await prisma.supply.findMany({
      select: { id: true, name: true, nameKey: true, sectionId: true },
    }),
    await prisma.supplySection.findMany({
      select: { id: true, nameKey: true },
    }),
  );
  await prisma.supply.createMany({
    data: plan.create.map((s) => ({
      ...s,
      countUnit: 'un',
      deductOnSale: false,
    })),
  });
  for (const { id, sectionId } of plan.fillSection)
    await prisma.supply.update({ where: { id }, data: { sectionId } });
  console.log(
    `Insumos: ${plan.create.length} criados, ${plan.fillSection.length} ganharam seção, ${plan.matched.length} já existiam.`,
  );
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    const adminId = await seedUsers(prisma);
    await seedPaymentMethods(prisma);
    await seedDeliveryZones(prisma);
    await seedExpenseTypes(prisma);
    await seedMotoboyRates(prisma, adminId);
    await seedSupplies(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
