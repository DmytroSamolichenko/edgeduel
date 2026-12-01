import type { Bet, Duel } from './types'
import { FEE } from './data'
import { clock } from './format'

/** Bets close when the duel starts. The timeline mark sits on the start. */
export const LOCK_AT = 0
export const MAX_BET = 5000

export const lockSec = (d: Duel) => Math.round(d.durationSec * LOCK_AT)
export const totalPool = (d: Duel) => d.pools[0] + d.pools[1]
export const bettingOpen = (d: Duel) => d.phase === 'upcoming'
export const roomInPool = (d: Duel) => Math.max(0, d.stake * 2 * 10 - totalPool(d))
export const sharePct = (d: Duel, s: 0 | 1) => {
  const total = totalPool(d)
  if (total <= 0) return 50
  return (d.pools[s] / total) * 100
}

/** Parimutuel: winners split the whole pool minus the fee, in proportion to their stake. */
export const netMult = (d: Duel, s: 0 | 1) => (d.pools[s] > 0 ? (totalPool(d) * (1 - FEE)) / d.pools[s] : 0)

/** Payout if `stake` is added to side `s` and that side wins (the bet itself moves the odds). */
export const projectedPayout = (d: Duel, s: 0 | 1, stake: number) =>
  (stake / (d.pools[s] + stake)) * (totalPool(d) + stake) * (1 - FEE)

export const betStatus = (d: Duel, b: Bet): 'open' | 'won' | 'lost' | 'refunded' => {
  if (d.phase !== 'settled') return 'open'
  if (d.draw) return 'refunded'
  return d.winner === b.side ? 'won' : 'lost'
}

/** What the bet is worth now: live share of the pool, or the final payout. */
export const betValue = (d: Duel, b: Bet) => {
  if (d.phase === 'settled') return b.payout ?? 0
  if (d.pools[b.side] <= 0) return b.stake * (1 - FEE)
  return (b.stake / d.pools[b.side]) * totalPool(d) * (1 - FEE)
}

export const remainingSec = (d: Duel) =>
  d.phase === 'upcoming' || d.phase === 'waiting' ? d.startsInSec : Math.max(0, d.durationSec - d.elapsedSec)

export const leader = (d: Duel): 0 | 1 | null =>
  Math.abs(d.pnlUsd[0] - d.pnlUsd[1]) < 0.01 ? null : d.pnlUsd[0] > d.pnlUsd[1] ? 0 : 1

export function lockInfo(d: Duel): { text: string; open: boolean } {
  if (d.phase === 'settled') return { text: d.draw ? 'Draw' : 'Settled', open: false }
  if (d.phase === 'waiting') return { text: 'Waiting for the opponent', open: false }
  if (d.phase === 'upcoming') return { text: `Starts in ${clock(d.startsInSec)} · betting open`, open: true }
  if (bettingOpen(d)) return { text: `Betting closes in ${clock(Math.max(0, lockSec(d) - d.elapsedSec))}`, open: true }
  return { text: `Betting locked · ${clock(d.durationSec - d.elapsedSec)} left`, open: false }
}
