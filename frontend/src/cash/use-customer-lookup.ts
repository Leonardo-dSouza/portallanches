import { useState, type Dispatch, type SetStateAction } from 'react';
import type { CashApi } from '../api/cash-api';
import type { Customer, DeliveryZone } from '../api/types';
import { toNeighborhoodKey } from './neighborhood-key';
import { zoneDefaults, type OrderFormValues } from './order-form-values';

/** O cliente para gravar e o formulário com os dados dele (como na busca ao sair do campo). */
export interface ResolvedCustomer {
  known: Customer | null;
  values: OrderFormValues;
}

export interface CustomerLookup {
  /** Cadastro achado pelo nome (ou do pedido em edição); null = cliente novo. */
  known: Customer | null;
  /**
   * O cadastro veio da busca pelo nome: pode ser um homônimo, então outro endereço pergunta se
   * é outra pessoa (S5-11). O do pedido em edição não pergunta.
   */
  byName: boolean;
  /** Homônimos achados pelo nome, para o caixa escolher pela rua; vazio = nada a escolher. */
  candidates: Customer[];
  /** Limpa o cliente e a lista de homônimos (comanda nova). */
  reset(): void;
  /**
   * Busca pelo nome (o formulário não tem telefone desde 2026-11-21): 1 achado preenche rua,
   * bairro, taxa e código; vários viram `candidates`.
   */
  lookupName(values: OrderFormValues): Promise<void>;
  /** O caixa escolheu um dos homônimos: preenche como no achado único. */
  choose(customer: Customer): void;
  /**
   * Na hora de salvar o fiado do balcão (Enter direto no Nome, sem sair do campo): o cliente já
   * achado, ou procurado agora. Homônimos ainda não mostrados viram `candidates` e voltam null
   * (o caixa escolhe); com a lista à vista, seguir é cadastrar um novo.
   */
  resolve(values: OrderFormValues): Promise<ResolvedCustomer | null>;
  /** Avisa que o caixa digitou num campo, para esquecer o cliente quando ele deixa de ser o mesmo. */
  typed(field: keyof OrderFormValues, value: string): void;
}

function filledFrom(
  values: OrderFormValues,
  customer: Customer,
  zones: DeliveryZone[],
): OrderFormValues {
  const zone = zones.find((z) => z.id === customer.deliveryZoneId);
  return {
    ...values,
    customerName: customer.name,
    street: customer.street ?? '',
    houseNumber: customer.number ?? '',
    reference: customer.reference ?? '',
    neighborhood: zone?.neighborhood ?? '',
    ...zoneDefaults(zone),
  };
}

/**
 * O nome identifica o cliente, então outro nome é outra pessoa: assim o cadastro achado não é
 * sobrescrito com a pessoa errada.
 */
function isAnotherCustomer(
  known: Customer,
  field: keyof OrderFormValues,
  value: string,
): boolean {
  if (field !== 'customerName') return false;
  return toNeighborhoodKey(value) !== toNeighborhoodKey(known.name);
}

/** Estado da busca e os passos que as ações combinam. */
interface LookupCore {
  known: Customer | null;
  byName: boolean;
  candidates: Customer[];
  setCandidates(list: Customer[]): void;
  forget(): void;
  fill(customer: Customer): void;
  find(values: OrderFormValues): Promise<Customer[]>;
}

function useLookupCore(
  cash: CashApi,
  zones: DeliveryZone[],
  setValues: Dispatch<SetStateAction<OrderFormValues>>,
  initial: Customer | null,
): LookupCore {
  const [known, setKnown] = useState<Customer | null>(initial);
  // O cliente do pedido em edição não veio pelo nome: na edição não se pergunta (S5-11).
  const [byName, setByName] = useState(false);
  const [candidates, setCandidates] = useState<Customer[]>([]);
  const remember = (customer: Customer | null, viaName: boolean) => {
    setKnown(customer);
    setByName(viaName);
  };
  const fill = (customer: Customer) => {
    remember(customer, true);
    setCandidates([]);
    setValues((current) => filledFrom(current, customer, zones));
  };
  const find = (values: OrderFormValues) => findNamed(cash, values);
  const forget = () => remember(null, false);
  return { known, byName, candidates, setCandidates, forget, fill, find };
}

function findNamed(
  cash: CashApi,
  values: OrderFormValues,
): Promise<Customer[]> {
  const name = values.customerName.trim();
  return name ? cash.findCustomersByName(name) : Promise.resolve([]);
}

async function lookupName(core: LookupCore, values: OrderFormValues) {
  if (core.known) return;
  const found = await core.find(values);
  if (found.length === 1) return core.fill(found[0]);
  core.setCandidates(found);
}

function typedInto(
  core: LookupCore,
  field: keyof OrderFormValues,
  value: string,
): void {
  if (field === 'customerName') core.setCandidates([]);
  if (core.known && isAnotherCustomer(core.known, field, value)) core.forget();
}

async function resolveCustomer(
  core: LookupCore,
  values: OrderFormValues,
  zones: DeliveryZone[],
): Promise<ResolvedCustomer | null> {
  const { known, candidates } = core;
  if (known || candidates.length > 0) return { known, values };
  const found = await core.find(values);
  if (found.length > 1) {
    core.setCandidates(found);
    return null;
  }
  if (found.length === 0) return { known: null, values };
  core.fill(found[0]);
  return { known: found[0], values: filledFrom(values, found[0], zones) };
}

/**
 * @example const lookup = useCustomerLookup(cash, zones, setValues, null); await lookup.lookupName(values);
 */
export function useCustomerLookup(
  cash: CashApi,
  zones: DeliveryZone[],
  setValues: Dispatch<SetStateAction<OrderFormValues>>,
  initial: Customer | null,
): CustomerLookup {
  const core = useLookupCore(cash, zones, setValues, initial);
  const { known, byName, candidates } = core;
  return {
    known,
    byName,
    candidates,
    reset: () => {
      core.forget();
      core.setCandidates([]);
    },
    lookupName: (values) => lookupName(core, values),
    choose: core.fill,
    typed: (field, value) => typedInto(core, field, value),
    resolve: (values) => resolveCustomer(core, values, zones),
  };
}
