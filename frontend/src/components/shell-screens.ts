import {
  Calculator,
  ChartColumn,
  MessagesSquare,
  ShoppingBasket,
  SlidersHorizontal,
} from 'lucide-react';
import type { AppIcon } from './phosphor-icons';

interface ShellScreen {
  to: string;
  label: string;
  /** Só na barra de baixo do celular. */
  Icon: AppIcon;
  /** Fora da barra do celular (2026-11-05): Compras, Custos e Cadastros superlotavam o rodapé. */
  wideOnly?: boolean;
}

/** As telas só do admin, depois de Caixa e Estoque: na barra de cima e no menu do Caixa. */
export const ADMIN_SCREENS: readonly ShellScreen[] = [
  { to: '/analise', label: 'Análise', Icon: ChartColumn },
  { to: '/compras', label: 'Compras', Icon: ShoppingBasket, wideOnly: true },
  { to: '/custos', label: 'Custos', Icon: Calculator, wideOnly: true },
  {
    to: '/cadastros',
    label: 'Cadastros',
    Icon: SlidersHorizontal,
    wideOnly: true,
  },
  // Assistente do dono (2026-12-12): também no celular, para perguntar de qualquer lugar.
  { to: '/assistente', label: 'Assistente', Icon: MessagesSquare },
];

export const ROLE_LABEL = { ADMIN: 'Administrador', CAIXA: 'Caixa' } as const;
