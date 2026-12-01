use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Stake must be greater than zero")]
    ZeroStake,
    #[msg("Leverage must be 3, 5, 10, or 20")]
    BadLeverage,
    #[msg("Duration must be between 1 and 60 minutes")]
    BadDuration,
    #[msg("Unknown market")]
    BadMarket,
    #[msg("You cannot accept your own duel")]
    SelfAccept,
    #[msg("This duel is not waiting for an opponent")]
    NotWaiting,
    #[msg("Stake does not match")]
    StakeMismatch,
    #[msg("Betting is closed")]
    BettingClosed,
    #[msg("Traders in this duel cannot bet")]
    TraderBet,
    #[msg("Spectator pool would exceed 10 duel banks")]
    PoolCap,
    #[msg("Minimum bet is 1 USDC")]
    BetTooSmall,
    #[msg("You already have a bet on this duel")]
    AlreadyBet,
    #[msg("Pick side A or side B")]
    BadSide,
    #[msg("Too early to start")]
    TooEarly,
    #[msg("Duel is not ready to start")]
    NotUpcoming,
    #[msg("Duel is not live")]
    NotLive,
    #[msg("Too early to settle")]
    TooEarlySettle,
    #[msg("Pyth price is missing or stale")]
    BadPrice,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Duel is not finished")]
    NotFinished,
    #[msg("Math overflow")]
    Overflow,
}
