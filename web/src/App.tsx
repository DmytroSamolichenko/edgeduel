import { useCallback, useEffect, useRef, useState } from 'react'
import type { OpenBattle, Tab } from './types'
import { Header } from './components/Header'
import { BattleView } from './components/BattleView'
import { PredictView } from './components/PredictView'
import { DuelPage } from './components/DuelPage'
import { PositionsView } from './components/PositionsView'
import { Arena } from './components/Arena'
import { Toast } from './components/ui'
import { useMarket, type WalletChoice } from './store'
import { WalletDialog } from './components/WalletDialog'
import { programError } from './chain'
import './market.css'

interface Route {
  tab: Tab
  duelId?: string
}

const parse = (hash: string): Route => {
  const h = hash.replace(/^#/, '')
  if (h.startsWith('duel/')) return { tab: 'predict', duelId: h.slice(5) }
  if (h === 'arena' || h === 'positions') return { tab: h }
  return { tab: 'predict' }
}

export default function App() {
  const market = useMarket()
  const [route, setRoute] = useState<Route>(() => parse(location.hash))
  const [toast, setToast] = useState('')
  const [arenaId, setArenaId] = useState<string | null>(null)
  const [walletOpen, setWalletOpen] = useState(false)
  const timer = useRef(0)
  const phases = useRef(new Map<string, string>())

  const notify = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 3600)
  }, [])

  const go = (tab: Tab) => {
    location.hash = tab === 'predict' ? '' : tab
    if (!location.hash) history.replaceState(null, '', location.pathname)
    setRoute({ tab })
    window.scrollTo({ top: 0 })
  }

  useEffect(() => {
    const onHash = () => {
      setRoute(parse(location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.clearTimeout(timer.current)
    }
  }, [])

  useEffect(() => {
    for (const duel of market.duels) {
      const before = phases.current.get(duel.id)
      if (before === 'waiting' && duel.phase === 'upcoming' && duel.creator === market.address) setArenaId(duel.id)
      phases.current.set(duel.id, duel.phase)
    }
  }, [market.address, market.duels])

  const needWallet = useCallback(() => {
    if (market.connected) return true
    notify('Connect your wallet first')
    return false
  }, [market.connected, notify])

  const fail = (error: unknown) => notify(error instanceof Error ? error.message : programError(error))

  const createBattle = async (v: Pick<OpenBattle, 'market' | 'leverage' | 'entry' | 'durationMin'>) => {
    if (!needWallet()) return false
    try {
      await market.createDuel(v)
      notify('Battlefield open. Waiting for a challenger…')
      return true
    } catch (error) {
      fail(error)
      return false
    }
  }

  const challenge = (b: OpenBattle) => {
    setArenaId(b.id)
  }

  const toggleWallet = () => {
    if (market.connected) {
      void market.disconnect().then(() => notify('Wallet disconnected')).catch(fail)
      return
    }
    setWalletOpen(true)
  }

  const chooseWallet = (name: WalletChoice) => {
    setWalletOpen(false)
    void market.connect(name).then(() => notify(`${name} connected`)).catch(fail)
  }

  const { tab } = route
  const arena = market.duels.find((d) => d.id === arenaId)
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header tab={tab} onTab={go} onToggleWallet={toggleWallet} onFaucet={() => void market.faucet().then(() => notify('1,000 test USDC added')).catch(fail)} />
      <WalletDialog open={walletOpen} onClose={() => setWalletOpen(false)} onChoose={chooseWallet} />
      <main id="main" className="page" key={route.duelId ?? tab}>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === 'arena' ? (
            <BattleView battles={market.battles} onCreate={createBattle} onChallenge={challenge} />
          ) : tab === 'positions' ? (
            market.connected ? (
              <PositionsView notify={notify} />
            ) : (
              <div className="empty">
                <h3>Connect your wallet</h3>
                <p className="muted">Your bets, balance and winnings show up here once you connect.</p>
                <button className="btn btn-primary" onClick={toggleWallet}>
                  Connect wallet
                </button>
              </div>
            )
          ) : route.duelId ? (
            <DuelPage id={route.duelId} needWallet={needWallet} notify={notify} />
          ) : (
            <PredictView needWallet={needWallet} notify={notify} />
          )}
        </div>
      </main>
      <Toast message={toast} />
      {arena && (
        <Arena
          duel={arena}
          me={market.address}
          mark={market.marks[arena.market]}
          onAccept={async () => {
            if (!needWallet()) return
            await market.acceptDuel(arena.id)
            notify('Stake locked. Betting is open until the start.')
          }}
          onStart={() => market.startDuel(arena.id)}
          onSettle={() => market.settleDuel(arena.id)}
          onError={fail}
          onClose={() => setArenaId(null)}
          onRematch={() =>
            void createBattle({
              market: arena.market,
              leverage: arena.leverage,
              entry: arena.stake,
              durationMin: Math.round(arena.durationSec / 60),
            }).then((ok) => ok && setArenaId(null))
          }
        />
      )}
    </>
  )
}
