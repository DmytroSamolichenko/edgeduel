import { useWallet } from '@solana/wallet-adapter-react'
import { Connection, PublicKey } from '@solana/web3.js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  baseUnits,
  claimAmount,
  fetchBets,
  fetchConfig,
  fetchDuels,
  humanPrice,
  ixAccept,
  ixBet,
  ixClaim,
  ixCreateDuel,
  ixFaucet,
  ixInitialize,
  ixSettle,
  ixStart,
  latestMark,
  programError,
  RPC,
  send,
  sendWithPrice,
  tokenBalance,
  usdc,
  type ChainWallet,
  type FeedMarket,
  type RawBet,
  type RawDuel,
} from './chain'
import { MARGIN_USDC, virtualPnl } from './equity'
import { netMult } from './market'
import { walletTrader } from './traders'
import type { Bet, Duel, FeedItem, Market, OpenBattle } from './types'

interface Result {
  ok: true
  mult: number
}
interface Failure {
  ok: false
  error: string
}

export type WalletChoice = 'Phantom' | 'Solflare'

interface Ctx {
  duels: Duel[]
  battles: OpenBattle[]
  bets: Bet[]
  balance: number
  connected: boolean
  address: string
  connect: (name: WalletChoice) => Promise<void>
  disconnect: () => Promise<void>
  placeBet: (duelId: string, side: 0 | 1, stake: number) => Promise<Result | Failure>
  claim: (betId: string) => Promise<void>
  claimAll: () => Promise<void>
  createDuel: (v: { market: Market; leverage: number; entry: number; durationMin: number }) => Promise<void>
  acceptDuel: (duelId: string) => Promise<void>
  startDuel: (duelId: string) => Promise<void>
  settleDuel: (duelId: string) => Promise<void>
  faucet: () => Promise<void>
  marks: Record<Market, number>
}

const MarketCtx = createContext<Ctx | null>(null)
const connection = new Connection(RPC, { commitment: 'confirmed', disableRetryOnRateLimit: true })
const MARKETS: Market[] = ['SOL', 'BTC', 'ETH']
const history = new Map<string, { pnl: [number[], number[]]; prob: number[] }>()

const emptyMarks = (): Record<Market, number> => ({ SOL: 0, BTC: 0, ETH: 0 })

const priceOf = (raw: bigint, exponent: number) => (raw === 0n ? 0 : humanPrice(raw, exponent))

function mapDuel(raw: RawDuel, marks: Record<Market, number>, bets: RawBet[], wallet: string, now: number): Duel {
  const market = MARKETS[raw.market] ?? 'SOL'
  const phase = raw.status === 0 ? 'waiting' : raw.status === 1 ? 'upcoming' : raw.status === 2 ? 'live' : 'settled'
  const draw = raw.status === 4
  const entryPrice = priceOf(raw.entryPrice, raw.entryExponent)
  const exitPrice = priceOf(raw.exitPrice, raw.exitExponent)
  const mark = phase === 'live' ? marks[market] : exitPrice || entryPrice
  const usd0 = virtualPnl(1, raw.leverage, entryPrice, mark)
  const usd1 = virtualPnl(-1, raw.leverage, entryPrice, mark)
  const pnl: [number, number] = [(usd0 / MARGIN_USDC) * 100, (usd1 / MARGIN_USDC) * 100]
  const pools: [number, number] = [usdc(raw.poolA), usdc(raw.poolB)]
  const total = pools[0] + pools[1]
  const share = total > 0 ? Math.round((pools[0] / total) * 1000) / 10 : 50
  const prev = history.get(raw.address) ?? { pnl: [[0], [0]] as [number[], number[]], prob: [share] }
  const next = {
    pnl: [[...prev.pnl[0], pnl[0]].slice(-400), [...prev.pnl[1], pnl[1]].slice(-400)] as [number[], number[]],
    prob: [...prev.prob, share].slice(-400),
  }
  history.set(raw.address, next)
  const start = Number(raw.startTs)
  const creator = walletTrader(raw.creator)
  const opponent = raw.opponent === '11111111111111111111111111111111' ? walletTrader('') : walletTrader(raw.opponent)
  const feed: FeedItem[] = bets
    .filter((b) => b.duel === raw.address)
    .slice(0, 14)
    .map((b) => ({
      id: b.address,
      who: b.bettor === wallet ? 'You' : walletTrader(b.bettor).name,
      side: b.side === 0 ? 0 : 1,
      amount: usdc(b.amount),
      mine: b.bettor === wallet,
    }))
  return {
    id: raw.address,
    market,
    durationSec: Number(raw.duration),
    elapsedSec: phase === 'live' || phase === 'settled' ? Math.max(0, now - start) : 0,
    startsInSec: phase === 'upcoming' ? Math.max(0, start - now) : phase === 'waiting' ? Number(raw.duration) : 0,
    phase,
    sides: [creator, opponent],
    pools,
    pnl,
    pnlHist: next.pnl,
    probHist: next.prob,
    viewers: 0,
    winner: raw.winner === 0 || raw.winner === 1 ? raw.winner : null,
    draw,
    feed,
    stake: usdc(raw.stake),
    leverage: raw.leverage,
    entryPrice,
    pnlUsd: [usd0, usd1],
    creator: raw.creator,
    opponent: raw.opponent,
    startTs: start,
  }
}

export function MarketProvider({ children }: { children: React.ReactNode }) {
  const wallet = useWallet()
  const [duels, setDuels] = useState<Duel[]>([])
  const [raw, setRaw] = useState<RawDuel[]>([])
  const [bets, setBets] = useState<Bet[]>([])
  const [balance, setBalance] = useState(0)
  const [marks, setMarks] = useState<Record<Market, number>>(emptyMarks)
  const [revision, setRevision] = useState(0)
  const lock = useRef(false)
  const address = wallet.publicKey?.toBase58() ?? ''

  const refresh = useCallback(async () => {
    const [rows, betRows] = await Promise.all([fetchDuels(connection), fetchBets(connection)])
    const nextMarks = emptyMarks()
    await Promise.all(
      MARKETS.map(async (m) => {
        try {
          nextMarks[m] = await latestMark(m as FeedMarket)
        } catch {
          nextMarks[m] = 0
        }
      }),
    )
    const now = Math.floor(Date.now() / 1000)
    const mapped = rows.map((row) => mapDuel(row, nextMarks, betRows, address, now))
    const mine = betRows
      .filter((b) => b.bettor === address)
      .map((b) => {
        const duel = rows.find((d) => d.address === b.duel)
        const payout = duel ? claimAmount(b, duel) : null
        const duelUi = mapped.find((d) => d.id === b.duel)
        const mult = duelUi && duelUi.pools[b.side === 0 ? 0 : 1] > 0 ? netMult(duelUi, b.side === 0 ? 0 : 1) : 0
        return {
          id: b.address,
          duelId: b.duel,
          side: (b.side === 0 ? 0 : 1) as 0 | 1,
          stake: usdc(b.amount),
          entryMult: mult,
          payout,
          claimed: b.claimed,
        }
      })
    setRaw(rows)
    setDuels(mapped)
    setBets(mine)
    setMarks(nextMarks)
    if (wallet.publicKey) setBalance(await tokenBalance(connection, wallet.publicKey))
  }, [address, wallet.publicKey])

  useEffect(() => {
    let stop = false
    const tick = () => {
      refresh().catch(() => undefined)
    }
    tick()
    const id = window.setInterval(() => {
      if (!stop) tick()
    }, 12000)
    return () => {
      stop = true
      window.clearInterval(id)
    }
  }, [refresh, revision])

  const signer = useCallback((): ChainWallet => {
    if (!wallet.publicKey || !wallet.signTransaction) throw new Error('Connect your wallet first')
    return {
      publicKey: wallet.publicKey,
      signTransaction: wallet.signTransaction,
      signAllTransactions: wallet.signAllTransactions,
    }
  }, [wallet])

  const done = useCallback(async (run: () => Promise<void>) => {
    if (lock.current) throw new Error('A transaction is already in flight')
    lock.current = true
    try {
      await run()
      setRevision((n) => n + 1)
    } catch (error) {
      throw new Error(programError(error))
    } finally {
      lock.current = false
    }
  }, [])

  const connect = useCallback(async (name: WalletChoice) => {
    const pick = wallet.wallets.find((item) => item.adapter.name === name)
    if (!pick) throw new Error(`Install ${name}`)
    if (wallet.wallet?.adapter.name !== pick.adapter.name) wallet.select(pick.adapter.name)
    await pick.adapter.connect()
  }, [wallet])

  const disconnect = useCallback(async () => {
    await wallet.disconnect()
  }, [wallet])

  const createDuel = useCallback(
    async (v: { market: Market; leverage: number; entry: number; durationMin: number }) => {
      await done(async () => {
        const w = signer()
        const config = await fetchConfig(connection)
        const nonce = config?.nextNonce ?? 0n
        const setup = config ? [] : [ixInitialize(w.publicKey)]
        if (setup.length) await send(connection, w, setup)
        const market = MARKETS.indexOf(v.market)
        await send(connection, w, [ixCreateDuel(w.publicKey, nonce, baseUnits(v.entry), market, v.leverage, BigInt(v.durationMin * 60))])
      })
    },
    [done, signer],
  )

  const acceptDuel = useCallback(
    async (duelId: string) => {
      await done(async () => {
        const w = signer()
        const row = raw.find((d) => d.address === duelId)
        if (!row) throw new Error('This duel no longer exists')
        await send(connection, w, [ixAccept(w.publicKey, new PublicKey(duelId), row.stake)])
      })
    },
    [done, raw, signer],
  )

  const placeBet = useCallback(
    async (duelId: string, side: 0 | 1, stake: number): Promise<Result | Failure> => {
      const duel = duels.find((d) => d.id === duelId)
      if (!duel) return { ok: false, error: 'This duel no longer exists' }
      try {
        await done(async () => {
          const w = signer()
          const { PublicKey } = await import('@solana/web3.js')
          await send(connection, w, [ixBet(w.publicKey, new PublicKey(duelId), baseUnits(stake), side)])
        })
        const mult = netMult({ ...duel, pools: side === 0 ? [duel.pools[0] + stake, duel.pools[1]] : [duel.pools[0], duel.pools[1] + stake] }, side)
        return { ok: true, mult }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Bet failed' }
      }
    },
    [done, duels, signer],
  )

  const withPrice = useCallback(
    async (duelId: string, build: (price: PublicKey, row: RawDuel, w: ChainWallet) => ReturnType<typeof ixStart>) => {
      await done(async () => {
        const w = signer()
        const row = raw.find((d) => d.address === duelId)
        if (!row) throw new Error('This duel no longer exists')
        const market = MARKETS[row.market] ?? 'SOL'
        await sendWithPrice(connection, w, market, (price) => build(price, row, w))
      })
    },
    [done, raw, signer],
  )

  const startDuel = useCallback(
    async (duelId: string) => {
      await withPrice(duelId, (price, _row, w) => ixStart(w.publicKey, new PublicKey(duelId), price))
    },
    [withPrice],
  )

  const settleDuel = useCallback(
    async (duelId: string) => {
      await withPrice(duelId, (price, row, w) =>
        ixSettle(w.publicKey, new PublicKey(duelId), new PublicKey(row.creator), new PublicKey(row.opponent), price),
      )
    },
    [withPrice],
  )

  const claim = useCallback(
    async (betId: string) => {
      await done(async () => {
        const w = signer()
        const bet = bets.find((b) => b.id === betId)
        if (!bet) throw new Error('Bet not found')
        await send(connection, w, [ixClaim(w.publicKey, new PublicKey(bet.duelId))])
      })
    },
    [bets, done, signer],
  )

  const claimAll = useCallback(async () => {
    const due = bets.filter((b) => !b.claimed && b.payout)
    for (const bet of due) await claim(bet.id)
  }, [bets, claim])

  const faucet = useCallback(async () => {
    await done(async () => {
      const w = signer()
      const config = await fetchConfig(connection)
      const ixs = config ? [ixFaucet(w.publicKey)] : [ixInitialize(w.publicKey), ixFaucet(w.publicKey)]
      await send(connection, w, ixs)
    })
  }, [done, signer])

  const battles = useMemo<OpenBattle[]>(
    () =>
      duels
        .filter((d) => d.phase === 'waiting')
        .map((d) => ({
          id: d.id,
          trader: d.sides[0],
          rank: 0,
          wins: 0,
          losses: 0,
          market: d.market,
          leverage: d.leverage,
          entry: d.stake,
          durationMin: Math.round(d.durationSec / 60),
          status: 'open' as const,
          mine: d.creator === address,
        })),
    [address, duels],
  )

  const value = useMemo<Ctx>(
    () => ({
      duels,
      battles,
      bets,
      balance,
      connected: wallet.connected,
      address,
      connect,
      disconnect,
      placeBet,
      claim,
      claimAll,
      createDuel,
      acceptDuel,
      startDuel,
      settleDuel,
      faucet,
      marks,
    }),
    [acceptDuel, address, balance, battles, bets, claim, claimAll, connect, createDuel, disconnect, duels, faucet, marks, placeBet, settleDuel, startDuel, wallet.connected],
  )

  return <MarketCtx.Provider value={value}>{children}</MarketCtx.Provider>
}

export function useMarket() {
  const ctx = useContext(MarketCtx)
  if (!ctx) throw new Error('useMarket must be used inside MarketProvider')
  return ctx
}
