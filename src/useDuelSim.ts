import { useEffect, useRef, useState } from 'react'
import { virtualPnl } from './equity'

export interface DuelState {
  tick: number
  pnl: [number, number]
  hist: [number[], number[]]
  delta: [number, number]
  leader: 0 | 1 | null
  leadChanges: number
  lastLeadChangeTick: number
  liquidated: null
  done: boolean
}

interface Cfg {
  leverage: number
  margin: number
  entryPrice: number
  mark: number
  signs: [number, number]
  startTs: number
  endTs: number
  settled: boolean
}

const fresh = (): DuelState => ({
  tick: 0,
  pnl: [0, 0],
  hist: [[0], [0]],
  delta: [0, 0],
  leader: null,
  leadChanges: 0,
  lastLeadChangeTick: -99,
  liquidated: null,
  done: false,
})

/** Equity from the shared margin and the Pyth mark. Replaces the old random walk. */
export function useDuelSim(active: boolean, cfg: Cfg) {
  const [state, setState] = useState<DuelState>(fresh)
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  const ref = useRef(state)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => window.clearInterval(id)
  }, [])

  const sign0 = cfg.signs[0]
  const sign1 = cfg.signs[1]
  useEffect(() => {
    if (!active) return
    const pnl: [number, number] = [
      virtualPnl(sign0, cfg.leverage, cfg.entryPrice, cfg.mark),
      virtualPnl(sign1, cfg.leverage, cfg.entryPrice, cfg.mark),
    ]
    const prev = ref.current
    const delta: [number, number] = [pnl[0] - prev.pnl[0], pnl[1] - prev.pnl[1]]
    const diff = pnl[0] - pnl[1]
    const leader: 0 | 1 | null = Math.abs(diff) < 0.01 ? null : diff > 0 ? 0 : 1
    const flipped = prev.leader !== null && leader !== null && leader !== prev.leader
    const next: DuelState = {
      tick: prev.tick + 1,
      pnl,
      hist: [[...prev.hist[0], pnl[0]].slice(-400), [...prev.hist[1], pnl[1]].slice(-400)],
      delta,
      leader,
      leadChanges: prev.leadChanges + (flipped ? 1 : 0),
      lastLeadChangeTick: flipped ? prev.tick + 1 : prev.lastLeadChangeTick,
      liquidated: null,
      done: cfg.settled || (cfg.endTs > 0 && now >= cfg.endTs),
    }
    ref.current = next
    setState(next)
  }, [active, cfg.entryPrice, cfg.endTs, cfg.leverage, cfg.mark, cfg.settled, sign0, sign1, now])

  const span = Math.max(1, cfg.endTs - cfg.startTs)
  const progress = cfg.startTs > 0 ? Math.min(1, Math.max(0, (now - cfg.startTs) / span)) : 0
  const remainingSec = cfg.endTs > 0 ? Math.max(0, cfg.endTs - now) : Math.round(span)
  return { ...state, totalTicks: Math.max(state.hist[0].length - 1, 1), progress, remainingSec, now }
}
