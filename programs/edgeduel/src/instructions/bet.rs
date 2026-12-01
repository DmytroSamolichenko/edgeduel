use crate::consts::{MIN_BET, POOL_CAP_BANKS};
use crate::errors::ErrorCode;
use crate::state::{Bet, Config, Duel, DuelStatus};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(
        mut,
        seeds = [b"duel", duel.creator.as_ref(), &duel.nonce.to_le_bytes()],
        bump = duel.bump,
    )]
    pub duel: Account<'info, Duel>,
    #[account(
        init,
        payer = bettor,
        space = 8 + Bet::INIT_SPACE,
        seeds = [b"bet", duel.key().as_ref(), bettor.key().as_ref()],
        bump,
    )]
    pub bet: Account<'info, Bet>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Account<'info, Config>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [b"escrow", duel.key().as_ref()],
        bump = duel.escrow_bump,
    )]
    pub escrow: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = bettor,
        associated_token::mint = mint,
        associated_token::authority = bettor,
    )]
    pub bettor_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<PlaceBet>, amount: u64, side: u8) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let now = Clock::get()?.unix_timestamp;
    require!(duel.status == DuelStatus::Upcoming, ErrorCode::BettingClosed);
    require!(now < duel.start_ts, ErrorCode::BettingClosed);
    require!(amount >= MIN_BET, ErrorCode::BetTooSmall);
    require!(side == 0 || side == 1, ErrorCode::BadSide);
    let bettor = ctx.accounts.bettor.key();
    require!(bettor != duel.creator && bettor != duel.opponent, ErrorCode::TraderBet);

    let bank = duel.stake.checked_mul(2).ok_or(error!(ErrorCode::Overflow))?;
    let cap = bank.checked_mul(POOL_CAP_BANKS).ok_or(error!(ErrorCode::Overflow))?;
    let next = duel
        .pool_a
        .checked_add(duel.pool_b)
        .ok_or(error!(ErrorCode::Overflow))?
        .checked_add(amount)
        .ok_or(error!(ErrorCode::Overflow))?;
    require!(next <= cap, ErrorCode::PoolCap);

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.bettor_ata.to_account_info(),
                to: ctx.accounts.escrow.to_account_info(),
                authority: ctx.accounts.bettor.to_account_info(),
            },
        ),
        amount,
    )?;

    if side == 0 {
        duel.pool_a = duel.pool_a.checked_add(amount).ok_or(error!(ErrorCode::Overflow))?;
    } else {
        duel.pool_b = duel.pool_b.checked_add(amount).ok_or(error!(ErrorCode::Overflow))?;
    }

    let bet = &mut ctx.accounts.bet;
    bet.duel = duel.key();
    bet.bettor = bettor;
    bet.side = side;
    bet.amount = amount;
    bet.claimed = false;
    bet.bump = ctx.bumps.bet;
    Ok(())
}
