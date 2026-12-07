import type { Trader, TraderIcon } from './types'

const ICONS: TraderIcon[] = ['paw', 'steps', 'moon', 'slash', 'rocket', 'dice', 'target', 'hammer', 'waves', 'atom']
const COLORS = ['#8b5cf6', '#0ea5e9', '#f59e0b', '#10b981', '#6366f1', '#ec4899', '#ef4444', '#f97316', '#14b8a6', '#eab308']

export function walletTrader(pk: string): Trader {
  let hash = 0
  for (let i = 0; i < pk.length; i++) hash = (hash * 33 + pk.charCodeAt(i)) >>> 0
  const icon = ICONS[hash % ICONS.length] ?? 'user'
  const color = COLORS[hash % COLORS.length] ?? '#65a30d'
  const name = pk.length > 12 ? `${pk.slice(0, 4)}…${pk.slice(-4)}` : pk || 'Waiting'
  return { id: pk || 'waiting', name, color, icon }
}
