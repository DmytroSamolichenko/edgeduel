import assert from 'node:assert/strict'
import { DRAW_THRESHOLD, equities, isDraw, spectatorPayout } from '../src/equity.ts'

const margin = 1_000_000_000n
const stake = 25_000_000n

assert.equal(stake * 2n, 50_000_000n, 'the duel bank is both stakes')

{
  const [a, b] = equities(margin, 10n, 1_000_000n, 1_000_000n)
  assert.equal(a, b)
  assert.equal(isDraw(a, b), true)
}

{
  // margin * leverage / entry = 10, so a 500-tick move is a one-cent equity gap.
  const entry = 1_000_000_000n
  const [drawA, drawB] = equities(margin, 10n, entry, entry + 499n)
  assert.equal(isDraw(drawA, drawB), true)
  const [winA, winB] = equities(margin, 10n, entry, entry + 500n)
  const diff = winA - winB
  assert.equal(diff >= DRAW_THRESHOLD, true)
  assert.equal(isDraw(winA, winB), false)
  assert.equal(winA > winB, true)
}

{
  const [a, b] = equities(margin, 10n, 100n, 90n)
  assert.equal(b > a, true)
}

{
  const side = 10_000_000n
  const total = 40_000_000n
  const won = spectatorPayout(side, side, total, 500n, false)
  assert.equal(won, 38_000_000n)
  assert.equal(spectatorPayout(side, side, total, 500n, true), side)
  const bank = stake * 2n
  assert.equal(bank, 50_000_000n)
  assert.notEqual(won, bank - (bank * 500n) / 10_000n)
}

const providerUrl = process.env.ANCHOR_PROVIDER_URL
if (!providerUrl) {
  console.log('formula checks passed')
} else {
  const { Connection, Keypair, PublicKey } = await import('@solana/web3.js')
  const anchor = await import('@coral-xyz/anchor')
  const { ixAccept, ixBet, ixCreateDuel, ixFaucet, ixInitialize, send, fetchConfig, fetchDuels, PROGRAM_ID } = await import('../src/chain.ts')

  const provider = anchor.AnchorProvider.env()
  anchor.setProvider(provider)
  const connection = provider.connection as InstanceType<typeof Connection>
  const payer = provider.wallet
  const wallet = {
    publicKey: payer.publicKey,
    signTransaction: <T,>(tx: T) => payer.signTransaction(tx as never) as Promise<T>,
    signAllTransactions: payer.signAllTransactions
      ? <T,>(txs: T[]) => payer.signAllTransactions!(txs as never) as Promise<T[]>
      : undefined,
  }

  const opponent = Keypair.generate()
  const spectator = Keypair.generate()
  const air = async (pk: PublicKey) => {
    const sig = await connection.requestAirdrop(pk, 2_000_000_000)
    await connection.confirmTransaction(sig, 'confirmed')
  }
  await air(opponent.publicKey)
  await air(spectator.publicKey)

  const as = (kp: InstanceType<typeof Keypair>) => ({
    publicKey: kp.publicKey,
    signTransaction: async <T extends { partialSign: (...s: InstanceType<typeof Keypair>[]) => void; serialize: () => Buffer }>(tx: T) => {
      tx.partialSign(kp)
      return tx
    },
  })

  const config = await fetchConfig(connection)
  if (!config) await send(connection, wallet, [ixInitialize(wallet.publicKey)])
  await send(connection, wallet, [ixFaucet(wallet.publicKey)])
  await send(connection, as(opponent), [ixFaucet(opponent.publicKey)])
  await send(connection, as(spectator), [ixFaucet(spectator.publicKey)])

  const fresh = await fetchConfig(connection)
  const nonce = fresh?.nextNonce ?? 0n
  const created = await import('../src/chain.ts').then((m) => m.duelAddress(wallet.publicKey, nonce))
  await send(connection, wallet, [ixCreateDuel(wallet.publicKey, nonce, stake, 0, 10, 60n)])

  await assert.rejects(
    () => send(connection, as(opponent), [ixAccept(opponent.publicKey, created, stake + 1n)]),
    /Stake does not match|custom program error/,
  )
  await send(connection, as(opponent), [ixAccept(opponent.publicKey, created, stake)])

  await assert.rejects(
    () => send(connection, wallet, [ixBet(wallet.publicKey, created, 1_000_000n, 0)]),
    /Traders in this duel cannot bet|custom program error/,
  )

  const cap = stake * 2n * 10n + 1n
  await assert.rejects(
    () => send(connection, as(spectator), [ixBet(spectator.publicKey, created, cap, 0)]),
    /Spectator pool would exceed 10 duel banks|custom program error/,
  )

  await new Promise((resolve) => setTimeout(resolve, 61_000))
  await assert.rejects(
    () => send(connection, as(spectator), [ixBet(spectator.publicKey, created, 1_000_000n, 0)]),
    /Betting is closed|custom program error/,
  )

  const duels = await fetchDuels(connection)
  assert.equal(duels.some((d) => d.address === created.toBase58()), true)
  console.log('devnet-local instruction checks passed', PROGRAM_ID.toBase58())
}

console.log('edgeduel tests passed')
