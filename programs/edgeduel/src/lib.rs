use anchor_lang::prelude::*;

pub mod consts;
pub mod equity;
pub mod errors;
pub mod instructions;
pub mod state;

pub use instructions::accept::Accept;
pub use instructions::accept::{__client_accounts_accept, __cpi_client_accounts_accept};
pub use instructions::bet::PlaceBet;
pub use instructions::bet::{__client_accounts_place_bet, __cpi_client_accounts_place_bet};
pub use instructions::claim::Claim;
pub use instructions::claim::{__client_accounts_claim, __cpi_client_accounts_claim};
pub use instructions::create_duel::CreateDuel;
pub use instructions::create_duel::{__client_accounts_create_duel, __cpi_client_accounts_create_duel};
pub use instructions::faucet::Faucet;
pub use instructions::faucet::{__client_accounts_faucet, __cpi_client_accounts_faucet};
pub use instructions::initialize::Initialize;
pub use instructions::initialize::{__client_accounts_initialize, __cpi_client_accounts_initialize};
pub use instructions::settle::Settle;
pub use instructions::settle::{__client_accounts_settle, __cpi_client_accounts_settle};
pub use instructions::start::Start;
pub use instructions::start::{__client_accounts_start, __cpi_client_accounts_start};

declare_id!("5N3GDRNtZDYxVQZSVeej7YduiUqfJCQa1p3SQWri8HAB");

#[program]
pub mod edgeduel {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        instructions::initialize::handler(ctx)
    }

    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        instructions::faucet::handler(ctx)
    }

    pub fn create_duel(ctx: Context<CreateDuel>, stake: u64, market: u8, leverage: u8, duration_sec: i64) -> Result<()> {
        instructions::create_duel::handler(ctx, stake, market, leverage, duration_sec)
    }

    pub fn accept(ctx: Context<Accept>, stake: u64) -> Result<()> {
        instructions::accept::handler(ctx, stake)
    }

    pub fn bet(ctx: Context<PlaceBet>, amount: u64, side: u8) -> Result<()> {
        instructions::bet::handler(ctx, amount, side)
    }

    pub fn start(ctx: Context<Start>) -> Result<()> {
        instructions::start::handler(ctx)
    }

    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        instructions::settle::handler(ctx)
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::handler(ctx)
    }
}
