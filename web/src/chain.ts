import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token'
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
  type VersionedTransaction,
} from '@solana/web3.js'
import { FEE_BPS, spectatorPayout } from './equity'

export const RPC = 'https://api.devnet.solana.com'
export const PROGRAM_ID = new PublicKey('5N3GDRNtZDYxVQZSVeej7YduiUqfJCQa1p3SQWri8HAB')
export const HERMES = 'https://hermes.pyth.network'

const disc = (hex: string) => Buffer.from(hex, 'hex')

const IX = {
  initialize: disc('afaf6d1f0d989bed'),
  faucet: disc('00623b1e908e710c'),
  createDuel: disc('311c5d0b4bf245a5'),
  accept: disc('419646d885066b04'),
  bet: disc('5ecba67e14f3a952'),
  start: disc('3e0f75ec2f01598b'),
  settle: disc('af2ab957908366d4'),
  claim: disc('3ec6d6c1d59f6cd2'),
}

export const ACCOUNT = {
  config: disc('9b0caae01efacc82'),
  duel: disc('7ee5d23cb1877ce0'),
  bet: disc('9317233b0f4b9b20'),
}

export const FEEDS = {
  SOL: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  BTC: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  ETH: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
} as const

export type FeedMarket = keyof typeof FEEDS

const ALPH = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const b58 = (bytes: Uint8Array) => {
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  let num = 0n
  for (const b of bytes) num = num * 256n + BigInt(b)
  let out = ''
  while (num > 0n) {
    out = ALPH[Number(num % 58n)] + out
    num /= 58n
  }
  return '1'.repeat(zeros) + out
}

export const [CONFIG] = PublicKey.findProgramAddressSync([Buffer.from('config')], PROGRAM_ID)
export const [MINT] = PublicKey.findProgramAddressSync([Buffer.from('usdc-mint')], PROGRAM_ID)
export const [MINT_AUTHORITY] = PublicKey.findProgramAddressSync([Buffer.from('mint-authority')], PROGRAM_ID)

export const duelAddress = (creator: PublicKey, nonce: bigint) => {
  const n = Buffer.alloc(8)
  n.writeBigUInt64LE(nonce)
  return PublicKey.findProgramAddressSync([Buffer.from('duel'), creator.toBuffer(), n], PROGRAM_ID)[0]
}

export const escrowAddress = (duel: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('escrow'), duel.toBuffer()], PROGRAM_ID)[0]

export const betAddress = (duel: PublicKey, bettor: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('bet'), duel.toBuffer(), bettor.toBuffer()], PROGRAM_ID)[0]

export const ata = (owner: PublicKey) => getAssociatedTokenAddressSync(MINT, owner)

const ix = (data: Buffer, keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[]): TransactionInstruction => ({
  programId: PROGRAM_ID,
  keys,
  data,
})

const ro = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false })
const rw = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true })
const signer = (pubkey: PublicKey) => ({ pubkey, isSigner: true, isWritable: true })

export const ixInitialize = (payer: PublicKey) =>
  ix(IX.initialize, [
    signer(payer),
    rw(CONFIG),
    rw(MINT),
    ro(MINT_AUTHORITY),
    ro(TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])

export const ixFaucet = (user: PublicKey) =>
  ix(IX.faucet, [
    signer(user),
    ro(CONFIG),
    rw(MINT),
    ro(MINT_AUTHORITY),
    rw(ata(user)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])

export const ixCreateDuel = (creator: PublicKey, nonce: bigint, stake: bigint, market: number, leverage: number, durationSec: bigint) => {
  const duel = duelAddress(creator, nonce)
  const data = Buffer.alloc(8 + 8 + 1 + 1 + 8)
  IX.createDuel.copy(data, 0)
  data.writeBigUInt64LE(stake, 8)
  data.writeUInt8(market, 16)
  data.writeUInt8(leverage, 17)
  data.writeBigInt64LE(durationSec, 18)
  return ix(data, [
    signer(creator),
    rw(CONFIG),
    rw(duel),
    rw(escrowAddress(duel)),
    ro(MINT),
    rw(ata(creator)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])
}

export const ixAccept = (opponent: PublicKey, duel: PublicKey, stake: bigint) => {
  const data = Buffer.alloc(16)
  IX.accept.copy(data, 0)
  data.writeBigUInt64LE(stake, 8)
  return ix(data, [
    signer(opponent),
    rw(duel),
    ro(CONFIG),
    ro(MINT),
    rw(escrowAddress(duel)),
    rw(ata(opponent)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])
}

export const ixBet = (bettor: PublicKey, duel: PublicKey, amount: bigint, side: number) => {
  const data = Buffer.alloc(8 + 8 + 1)
  IX.bet.copy(data, 0)
  data.writeBigUInt64LE(amount, 8)
  data.writeUInt8(side, 16)
  return ix(data, [
    signer(bettor),
    rw(duel),
    rw(betAddress(duel, bettor)),
    ro(CONFIG),
    ro(MINT),
    rw(escrowAddress(duel)),
    rw(ata(bettor)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])
}

export const ixStart = (caller: PublicKey, duel: PublicKey, priceUpdate: PublicKey) =>
  ix(IX.start, [signer(caller), rw(duel), ro(priceUpdate)])

export const ixSettle = (caller: PublicKey, duel: PublicKey, creator: PublicKey, opponent: PublicKey, priceUpdate: PublicKey) =>
  ix(IX.settle, [
    signer(caller),
    rw(duel),
    ro(creator),
    ro(opponent),
    ro(priceUpdate),
    ro(MINT),
    rw(escrowAddress(duel)),
    rw(ata(creator)),
    rw(ata(opponent)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])

export const ixClaim = (bettor: PublicKey, duel: PublicKey) =>
  ix(IX.claim, [
    signer(bettor),
    ro(duel),
    rw(betAddress(duel, bettor)),
    ro(CONFIG),
    ro(MINT),
    rw(escrowAddress(duel)),
    rw(ata(bettor)),
    ro(TOKEN_PROGRAM_ID),
    ro(ASSOCIATED_TOKEN_PROGRAM_ID),
    ro(SystemProgram.programId),
  ])

export interface ChainWallet {
  publicKey: PublicKey
  signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>
  signAllTransactions?: <T extends Transaction | VersionedTransaction>(txs: T[]) => Promise<T[]>
}

export const send = async (connection: Connection, wallet: ChainWallet, instructions: TransactionInstruction[]) => {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed')
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(...instructions)
  const signed = await wallet.signTransaction(tx)
  const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false })
  await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
  return signature
}

const feedHex = (market: FeedMarket) => FEEDS[market]

export const latestMark = async (market: FeedMarket) => {
  const res = await fetch(`${HERMES}/v2/updates/price/latest?ids[]=${feedHex(market)}&parsed=true`)
  if (!res.ok) throw new Error('Pyth price is unavailable')
  const body = (await res.json()) as { parsed?: { price: { price: string; expo: number } }[] }
  const price = body.parsed?.[0]?.price
  if (!price) return 0
  return Number(price.price) * 10 ** price.expo
}

const latestUpdate = async (market: FeedMarket) => {
  const res = await fetch(`${HERMES}/v2/updates/price/latest?ids[]=${feedHex(market)}&encoding=base64`)
  if (!res.ok) throw new Error('Pyth update is unavailable')
  const body = (await res.json()) as { binary?: { data?: string[] } }
  const data = body.binary?.data
  if (!data?.length) throw new Error('Pyth update is empty')
  return data
}

export const sendWithPrice = async (
  connection: Connection,
  wallet: ChainWallet,
  market: FeedMarket,
  consumer: (priceUpdate: PublicKey) => TransactionInstruction,
) => {
  const { PythSolanaReceiver } = await import('@pythnetwork/pyth-solana-receiver')
  const update = await latestUpdate(market)
  const receiver = new PythSolanaReceiver({
    connection,
    wallet: {
      publicKey: wallet.publicKey,
      signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => wallet.signTransaction(tx),
      signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]) => {
        if (wallet.signAllTransactions) return wallet.signAllTransactions(txs)
        const signed: T[] = []
        for (const tx of txs) signed.push(await wallet.signTransaction(tx))
        return signed
      },
    } as never,
  })
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true })
  await builder.addPostPartiallyVerifiedPriceUpdates(update)
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount: (feed: string) => PublicKey) => [
    { instruction: consumer(getPriceUpdateAccount('0x' + feedHex(market))), signers: [] },
  ])
  await receiver.provider.sendAll(await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000 }), { skipPreflight: true })
}

class Reader {
  private offset = 8
  private readonly buf: Buffer
  constructor(buf: Buffer) {
    this.buf = buf
  }
  pubkey() {
    const key = new PublicKey(this.buf.subarray(this.offset, this.offset + 32))
    this.offset += 32
    return key
  }
  u64() {
    const n = this.buf.readBigUInt64LE(this.offset)
    this.offset += 8
    return n
  }
  i64() {
    const n = this.buf.readBigInt64LE(this.offset)
    this.offset += 8
    return n
  }
  i32() {
    const n = this.buf.readInt32LE(this.offset)
    this.offset += 4
    return n
  }
  u16() {
    const n = this.buf.readUInt16LE(this.offset)
    this.offset += 2
    return n
  }
  u8() {
    return this.buf.readUInt8(this.offset++)
  }
  bool() {
    return this.u8() === 1
  }
}

export interface RawConfig {
  mint: string
  feeBps: number
  nextNonce: bigint
}

export interface RawDuel {
  address: string
  creator: string
  opponent: string
  nonce: bigint
  stake: bigint
  market: number
  leverage: number
  margin: bigint
  startTs: bigint
  duration: bigint
  entryPrice: bigint
  entryExponent: number
  exitPrice: bigint
  exitExponent: number
  status: number
  poolA: bigint
  poolB: bigint
  winner: number
}

export interface RawBet {
  address: string
  duel: string
  bettor: string
  side: number
  amount: bigint
  claimed: boolean
}

const accounts = async (connection: Connection, discriminator: Buffer) => {
  const list = await connection.getProgramAccounts(PROGRAM_ID, {
    filters: [{ memcmp: { offset: 0, bytes: b58(discriminator) } }],
  })
  return list
}

export const fetchConfig = async (connection: Connection): Promise<RawConfig | null> => {
  const info = await connection.getAccountInfo(CONFIG)
  if (!info) return null
  const r = new Reader(Buffer.from(info.data))
  return { mint: r.pubkey().toBase58(), feeBps: r.u16(), nextNonce: (r.u16(), r.u64()) }
}

export const fetchDuels = async (connection: Connection): Promise<RawDuel[]> => {
  const list = await accounts(connection, ACCOUNT.duel)
  return list.map(({ pubkey, account }) => {
    const r = new Reader(Buffer.from(account.data))
    return {
      address: pubkey.toBase58(),
      creator: r.pubkey().toBase58(),
      opponent: r.pubkey().toBase58(),
      nonce: r.u64(),
      stake: r.u64(),
      market: r.u8(),
      leverage: r.u8(),
      margin: r.u64(),
      startTs: r.i64(),
      duration: r.i64(),
      entryPrice: r.i64(),
      entryExponent: r.i32(),
      exitPrice: r.i64(),
      exitExponent: r.i32(),
      status: r.u8(),
      poolA: r.u64(),
      poolB: r.u64(),
      winner: r.u8(),
    }
  })
}

export const fetchBets = async (connection: Connection): Promise<RawBet[]> => {
  const list = await accounts(connection, ACCOUNT.bet)
  return list.map(({ pubkey, account }) => {
    const r = new Reader(Buffer.from(account.data))
    return {
      address: pubkey.toBase58(),
      duel: r.pubkey().toBase58(),
      bettor: r.pubkey().toBase58(),
      side: r.u8(),
      amount: r.u64(),
      claimed: r.bool(),
    }
  })
}

export const tokenBalance = async (connection: Connection, owner: PublicKey) => {
  try {
    const balance = await connection.getTokenAccountBalance(ata(owner))
    return Number(balance.value.amount) / USDC
  } catch {
    return 0
  }
}

const USDC = 1_000_000

export const usdc = (base: bigint) => Number(base) / USDC
export const baseUnits = (human: number) => BigInt(Math.round(human * USDC))

export const humanPrice = (price: bigint, exponent: number) => Number(price) * 10 ** exponent

export const claimAmount = (bet: RawBet, duel: RawDuel) => {
  const drawn = duel.status === 4
  const settled = duel.status === 3
  if (!drawn && !settled) return null
  if (!drawn && duel.winner !== bet.side) return 0
  const total = duel.poolA + duel.poolB
  const side = bet.side === 0 ? duel.poolA : duel.poolB
  return usdc(spectatorPayout(bet.amount, side, total, BigInt(FEE_BPS), drawn))
}

export const programError = (error: unknown) => {
  const text = error instanceof Error ? error.message : String(error)
  const known: [string, string][] = [
    ['Stake does not match', 'Stake does not match'],
    ['Traders in this duel cannot bet', 'Traders in this duel cannot bet'],
    ['Betting is closed', 'Betting is closed'],
    ['Spectator pool would exceed 10 duel banks', 'Spectator pool is capped at 10 duel banks'],
    ['Minimum bet is 1 USDC', 'Minimum bet is 1 USDC'],
    ['You already have a bet', 'You already have a bet on this duel'],
    ['Nothing to claim', 'Nothing to claim'],
    ['Pyth price is missing', 'Pyth price is missing or stale'],
    ['insufficient funds', 'Not enough SOL for the fee, or not enough test USDC'],
    ['already in use', 'That account already exists'],
  ]
  const hit = known.find(([needle]) => text.includes(needle))
  return hit ? hit[1] : text.slice(0, 220)
}
