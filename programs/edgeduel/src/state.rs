use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub mint: Pubkey,
    pub fee_bps: u16,
    pub max_fee_bps: u16,
    pub next_nonce: u64,
    pub bump: u8,
    pub mint_authority_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Duel {
    pub creator: Pubkey,
    pub opponent: Pubkey,
    pub nonce: u64,
    pub stake: u64,
    pub market: Market,
    pub leverage: u8,
    pub margin: u64,
    pub start_ts: i64,
    pub duration: i64,
    pub entry_price: i64,
    pub entry_exponent: i32,
    pub exit_price: i64,
    pub exit_exponent: i32,
    pub status: DuelStatus,
    pub pool_a: u64,
    pub pool_b: u64,
    pub winner: u8,
    pub bump: u8,
    pub escrow_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub duel: Pubkey,
    pub bettor: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum Market {
    Sol,
    Btc,
    Eth,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum DuelStatus {
    Waiting,
    Upcoming,
    Live,
    Settled,
    Drawn,
}

impl Market {
    pub fn from_byte(v: u8) -> Option<Self> {
        match v {
            0 => Some(Self::Sol),
            1 => Some(Self::Btc),
            2 => Some(Self::Eth),
            _ => None,
        }
    }
}
