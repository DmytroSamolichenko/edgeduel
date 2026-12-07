/** Same integer formula as programs/edgeduel/src/equity.rs. Amounts are USDC base units (6 decimals). */

export const MARGIN = 1_000_000_000n
export const MARGIN_USDC = 1000
export const DRAW_THRESHOLD = 10_000n
export const FEE_BPS = 500n
export const USDC_FACTOR = 1_000_000

export const pnl = (sign: bigint, margin: bigint, leverage: bigint, entry: bigint, mark: bigint) =>
  ((margin * leverage * (mark - entry)) / entry) * sign

export const equities = (margin: bigint, leverage: bigint, entry: bigint, mark: bigint) => {
  const base = margin
  return [base + pnl(1n, margin, leverage, entry, mark), base + pnl(-1n, margin, leverage, entry, mark)] as const
}

export const isDraw = (a: bigint, b: bigint) => {
  const diff = a >= b ? a - b : b - a
  return diff < DRAW_THRESHOLD
}

export const spectatorPayout = (amount: bigint, sidePool: bigint, total: bigint, feeBps: bigint, drawn: boolean) => {
  if (drawn) return amount
  const fee = (total * feeBps) / 10_000n
  return (amount * (total - fee)) / sidePool
}

/** Live chart. Human dollars, same ratio the program uses. */
export const virtualPnl = (sign: number, leverage: number, entry: number, mark: number) => {
  if (!(entry > 0) || !(mark > 0)) return 0
  return sign * MARGIN_USDC * leverage * ((mark - entry) / entry)
}
