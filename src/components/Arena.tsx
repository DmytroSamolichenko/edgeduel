import { useEffect, useRef, useState } from 'react'
import { Check, Crown, Skull, Swords, X, Zap } from 'lucide-react'
import type { Duel, Trader } from '../types'
import { clock, duration, money, money2 } from '../format'
import { useCountUp } from '../hooks'
import { useDuelSim } from '../useDuelSim'
import { MARGIN_USDC } from '../equity'
import { walletTrader } from '../traders'
import { Avatar } from './ui'
import './arena.css'

interface Props {
  duel: Duel
  me: string
  mark: number
  onAccept: () => Promise<void>
  onStart: () => Promise<void>
  onSettle: () => Promise<void>
  onError: (error: unknown) => void
  onClose: () => void
  onRematch: () => void
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money2(Math.abs(n))}`

export function Arena({ duel, me, mark, onAccept, onStart, onSettle, onError, onClose, onRematch }: Props) {
  const iAmCreator = duel.creator === me
  const otherPk = iAmCreator ? duel.opponent : duel.creator
  const meTrader = walletTrader(me || 'you')
  const otherTrader = otherPk && otherPk !== '11111111111111111111111111111111' ? walletTrader(otherPk) : walletTrader('')
  const players: [Trader, Trader] = [meTrader, otherTrader]
  const [view, setView] = useState<0 | 1>(0)
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  const [confirmExit, setConfirmExit] = useState(false)
  const [busy, setBusy] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const started = useRef(false)
  const settled = useRef(false)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 250)
    return () => window.clearInterval(id)
  }, [])

  const secsToStart = duel.startTs > 0 ? duel.startTs - now : 999
  const endTs = duel.startTs > 0 ? duel.startTs + duel.durationSec : 0
  const live = duel.phase === 'live' || (duel.phase === 'upcoming' && secsToStart <= 0)
  const finished = duel.phase === 'settled'
  const signs: [number, number] = iAmCreator ? [1, -1] : [-1, 1]
  const sim = useDuelSim(live || finished, {
    leverage: duel.leverage,
    margin: MARGIN_USDC,
    entryPrice: duel.entryPrice,
    mark,
    signs,
    startTs: duel.startTs,
    endTs,
    settled: finished,
  })

  useEffect(() => {
    if (duel.phase !== 'upcoming' || secsToStart > 0 || started.current) return
    started.current = true
    onStart().catch((error) => {
      started.current = false
      onError(error)
    })
  }, [duel.phase, onError, onStart, secsToStart])

  useEffect(() => {
    if (duel.phase !== 'live' || now < endTs || settled.current) return
    settled.current = true
    onSettle().catch((error) => {
      settled.current = false
      onError(error)
    })
  }, [duel.phase, endTs, now, onError, onSettle])

  useEffect(() => {
    titleRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !live && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [live, onClose])

  const nameFor = (i: 0 | 1) => (i === view ? 'You' : players[i].name || 'Challenger')
  const pool = duel.stake * 2
  const mySide: 0 | 1 = iAmCreator ? 0 : 1
  const won = duel.winner === mySide
  const left = view
  const right = (1 - view) as 0 | 1
  const viewerPnl: [number, number] = iAmCreator ? duel.pnlUsd : [duel.pnlUsd[1], duel.pnlUsd[0]]
  const shown = finished ? viewerPnl : sim.pnl

  const accept = async () => {
    setBusy(true)
    try {
      await onAccept()
    } catch (error) {
      onError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="arena" role="dialog" aria-modal="true" aria-labelledby="arena-title">
      <div className="arena-bg" aria-hidden="true" />
      <header className="arena-bar">
        <span className="arena-tag">
          <Swords size={14} /> {duel.market} / USDC · {duel.leverage}x · {duration(Math.round(duel.durationSec / 60))}
        </span>
        <div className="segmented" role="group" aria-label="Preview screen">
          <button aria-pressed={view === 0} onClick={() => setView(0)}>
            Your screen
          </button>
          <button aria-pressed={view === 1} onClick={() => setView(1)}>
            {players[1].name}'s screen
          </button>
        </div>
        {live && !finished ? (
          <button className="btn btn-ghost btn-sm" onClick={() => (confirmExit ? onClose() : setConfirmExit(true))} onBlur={() => setConfirmExit(false)}>
            <X size={15} /> {confirmExit ? 'Leave duel' : 'Forfeit'}
          </button>
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={15} /> Leave
          </button>
        )}
      </header>

      <div className="arena-stage">
        {duel.phase === 'waiting' && (
          <section className="invite">
            <div className="clash" aria-hidden="true">
              <div className="clash-l">
                <Avatar trader={players[left]} size={92} />
                <b>{nameFor(left)}</b>
              </div>
              <div className="clash-vs">VS</div>
              <div className="clash-r">
                <Avatar trader={players[right]} size={92} />
                <b>{nameFor(right)}</b>
              </div>
            </div>
            <h1 id="arena-title" tabIndex={-1} ref={titleRef} className="invite-title">
              {iAmCreator ? 'Waiting for a challenger' : `${players[1].name} opened a battlefield`}
            </h1>
            <p className="muted">
              {duel.market} / USDC · {duel.leverage}x leverage · {duration(Math.round(duel.durationSec / 60))} · virtual equity decides the winner
            </p>
            <Summary stake={duel.stake} pool={pool} />
            {!iAmCreator ? (
              <div className="invite-actions">
                <button className="btn btn-ghost" onClick={onClose}>
                  Decline
                </button>
                <button className="btn btn-primary" disabled={busy} onClick={() => void accept()}>
                  <Zap size={16} /> Accept · lock {money(duel.stake)}
                </button>
              </div>
            ) : (
              <p className="waiting" role="status">
                Waiting for a challenger to lock {money(duel.stake)}
                <span className="dots" aria-hidden="true" />
              </p>
            )}
          </section>
        )}

        {duel.phase === 'upcoming' && secsToStart > 3 && (
          <section className="invite">
            <h1 id="arena-title" tabIndex={-1} ref={titleRef} className="invite-title">
              Stakes locked
            </h1>
            <p className="muted">Betting is open until the session starts.</p>
            <Summary stake={duel.stake} pool={pool} />
            <div className="locking" role="status">
              <p>
                <Check size={15} /> Starts in {clock(secsToStart)}
              </p>
            </div>
          </section>
        )}

        {duel.phase === 'upcoming' && secsToStart <= 3 && secsToStart > 0 && (
          <section className="countdown" aria-live="assertive">
            <span key={secsToStart} className="count">
              {Math.max(1, Math.ceil(secsToStart))}
            </span>
          </section>
        )}

        {(live || finished) && (
          <section className={`live-arena ${finished ? 'is-done' : ''}`}>
            <h1 id="arena-title" tabIndex={-1} ref={titleRef} className="sr-only">
              Live battle
            </h1>
            <div className="timer-wrap">
              <Ring progress={sim.progress} label={clock(sim.remainingSec)} urgent={sim.progress > 0.85 && !finished} />
              <p className="pool-line">
                Pool <b>{money(pool)}</b> · winner takes <b className="up">{money(pool)}</b>
              </p>
            </div>
            <div className="fighters">
              {[left, right].map((i, k) => (
                <Fighter
                  key={i}
                  side={k === 0 ? 'l' : 'r'}
                  trader={players[i]}
                  name={nameFor(i)}
                  isYou={i === view}
                  pnl={shown[i]}
                  margin={MARGIN_USDC}
                  hist={sim.hist[i]}
                  totalTicks={sim.totalTicks}
                  tick={sim.tick}
                  delta={sim.delta[i]}
                  leading={sim.leader === i}
                  result={
                    finished && !duel.draw && duel.winner !== null
                      ? (i === 0 ? duel.winner === mySide : duel.winner !== mySide)
                        ? 'win'
                        : 'lose'
                      : null
                  }
                />
              ))}
              <span className="fighters-vs" aria-hidden="true">
                VS
              </span>
            </div>
            <Tug pnl={[shown[left], shown[right]]} margin={MARGIN_USDC} />
            {live && !finished && sim.tick - sim.lastLeadChangeTick < 7 && sim.leader !== null && (
              <p key={sim.lastLeadChangeTick} className="lead-banner" role="status">
                <Zap size={15} /> Lead change · {nameFor(sim.leader)} takes the lead
              </p>
            )}
          </section>
        )}

        {finished && (
          <Result
            draw={duel.draw}
            won={won}
            winnerName={duel.winner === null ? '' : duel.winner === mySide ? 'You' : players[1].name}
            prize={pool}
            entry={duel.stake}
            onLeave={onClose}
            onRematch={onRematch}
          />
        )}
      </div>
    </div>
  )
}

function Summary({ stake, pool }: { stake: number; pool: number }) {
  return (
    <dl className="summary invite-sum">
      <div>
        <dt>Each stakes</dt>
        <dd>{money(stake)}</dd>
      </div>
      <div>
        <dt>Prize pool</dt>
        <dd>{money(pool)}</dd>
      </div>
      <div>
        <dt>Winner takes</dt>
        <dd className="up">{money(pool)}</dd>
      </div>
    </dl>
  )
}

function Ring({ progress, label, urgent }: { progress: number; label: string; urgent: boolean }) {
  const r = 46
  const c = 2 * Math.PI * r
  return (
    <div className={`ring ${urgent ? 'urgent' : ''}`} role="timer" aria-label={`Time left ${label}`}>
      <svg viewBox="0 0 108 108" aria-hidden="true">
        <circle cx="54" cy="54" r={r} className="ring-bg" />
        <circle cx="54" cy="54" r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * progress} transform="rotate(-90 54 54)" />
      </svg>
      <span className="tnum">{label}</span>
    </div>
  )
}

function Fighter({
  side,
  trader,
  name,
  isYou,
  pnl,
  margin,
  hist,
  totalTicks,
  tick,
  delta,
  leading,
  result,
}: {
  side: 'l' | 'r'
  trader: Trader
  name: string
  isYou: boolean
  pnl: number
  margin: number
  hist: number[]
  totalTicks: number
  tick: number
  delta: number
  leading: boolean
  result: 'win' | 'lose' | null
}) {
  const sign = pnl > 0.004 ? 'pos' : pnl < -0.004 ? 'neg' : 'flat'
  const pct = margin > 0 ? (pnl / margin) * 100 : 0
  return (
    <article className={`fighter side-${side} ${result ?? ''}`} data-sign={sign} data-you={isYou}>
      <header className="f-head">
        <div className="f-avatar">
          {leading && <Crown className="crown" size={18} aria-label="Leading" />}
          <Avatar trader={trader} size={46} />
        </div>
        <div>
          <h2>{name}</h2>
          <p className="muted">{isYou ? 'Your position' : 'Opponent'}</p>
        </div>
      </header>
      <p className="f-pnl" aria-label={`Virtual PnL ${signed(pnl)}`}>
        <span key={tick} className={`num ${delta > 0 ? 'tick-up' : delta < 0 ? 'tick-down' : ''}`}>
          {signed(pnl)}
        </span>
      </p>
      <p className="f-pct tnum">
        {pct > 0 ? '+' : pct < 0 ? '−' : ''}
        {Math.abs(pct).toFixed(2)}% <span>virtual</span>
      </p>
      <Spark data={hist} total={totalTicks} scale={margin} />
    </article>
  )
}

function Spark({ data, total, scale }: { data: number[]; total: number; scale: number }) {
  const w = 260
  const h = 70
  const max = Math.max(scale * 0.06, ...data.map(Math.abs), 1)
  const x = (i: number) => (i / total) * w
  const y = (v: number) => h / 2 - (v / max) * (h / 2 - 5)
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const area = `${line} L${x(data.length - 1).toFixed(1)} ${h / 2} L0 ${h / 2} Z`
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2={w} y1={h / 2} y2={h / 2} className="spark-zero" />
      <path d={area} fill="currentColor" opacity="0.18" />
      <path d={line} className="spark-line" />
    </svg>
  )
}

function Tug({ pnl, margin }: { pnl: [number, number]; margin: number }) {
  const lead = Math.max(-45, Math.min(45, ((pnl[0] - pnl[1]) / Math.max(margin * 0.4, 1)) * 45))
  const l = 50 + lead
  const tone = (v: number) => (v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : 'flat')
  return (
    <div className="tug" aria-hidden="true">
      <div className={`tug-seg ${tone(pnl[0])}`} style={{ width: `${l}%` }} />
      <div className={`tug-seg ${tone(pnl[1])}`} style={{ width: `${100 - l}%` }} />
      <i className="tug-mark" style={{ left: `${l}%` }} />
    </div>
  )
}

function Result({
  draw,
  won,
  winnerName,
  prize,
  entry,
  onLeave,
  onRematch,
}: {
  draw: boolean
  won: boolean
  winnerName: string
  prize: number
  entry: number
  onLeave: () => void
  onRematch: () => void
}) {
  const amount = useCountUp(draw ? 0 : won ? prize - entry : entry, 1100)
  return (
    <div className={`result ${draw ? '' : won ? 'win' : 'lose'}`} role="alertdialog" aria-labelledby="res-t">
      {draw ? <Swords size={34} className="res-icon" /> : won ? <Crown size={34} className="res-icon" /> : <Skull size={34} className="res-icon" />}
      <h2 id="res-t">{draw ? 'Draw' : won ? 'Victory' : 'Defeat'}</h2>
      <p className="muted">
        {draw
          ? 'Equity finished within a cent. Both stakes come back and bets are refunded. Fee is zero.'
          : winnerName === 'You'
            ? 'You take the pool.'
            : `${winnerName} takes the pool.`}
      </p>
      <p className="res-amount tnum">
        {draw ? '' : won ? '+' : '−'}
        {money2(amount)}
      </p>
      <div className="invite-actions">
        <button className="btn btn-ghost" onClick={onLeave}>
          Back to battles
        </button>
        <button className="btn btn-primary" onClick={onRematch}>
          <Swords size={16} /> Rematch
        </button>
      </div>
    </div>
  )
}
