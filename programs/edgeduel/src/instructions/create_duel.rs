use crate::consts::{MARGIN, MAX_DURATION, MIN_DURATION};
use crate::equity::valid_leverage;
use crate::errors::ErrorCode;
use crate::state::{Config, Duel, DuelStatus, Market};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};

#[derive(Accounts)]
pub struct CreateDuel<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = creator,
        space = 8 + Duel::INIT_SPACE,
        seeds = [b"duel", creator.key().as_ref(), &config.next_nonce.to_le_bytes()],
        bump,
    )]
    pub duel: Account<'info, Duel>,
    #[account(
        init,
        payer = creator,
        seeds = [b"escrow", duel.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = duel,
    )]
    pub escrow: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    #[account(
        init_if_needed,
        payer = creator,
        associated_token::mint = mint,
        associated_token::authority = creator,
    )]
    pub creator_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<CreateDuel>, stake: u64, market: u8, leverage: u8, duration_sec: i64) -> Result<()> {
    require!(stake > 0, ErrorCode::ZeroStake);
    require!(valid_leverage(leverage), ErrorCode::BadLeverage);
    require!(duration_sec >= MIN_DURATION && duration_sec <= MAX_DURATION, ErrorCode::BadDuration);
    let market = Market::from_byte(market).ok_or(error!(ErrorCode::BadMarket))?;
    let nonce = ctx.accounts.config.next_nonce;

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.creator_ata.to_account_info(),
                to: ctx.accounts.escrow.to_account_info(),
                authority: ctx.accounts.creator.to_account_info(),
            },
        ),
        stake,
    )?;

    let duel = &mut ctx.accounts.duel;
    duel.creator = ctx.accounts.creator.key();
    duel.opponent = Pubkey::default();
    duel.nonce = nonce;
    duel.stake = stake;
    duel.market = market;
    duel.leverage = leverage;
    duel.margin = MARGIN;
    duel.start_ts = 0;
    duel.duration = duration_sec;
    duel.entry_price = 0;
    duel.entry_exponent = 0;
    duel.exit_price = 0;
    duel.exit_exponent = 0;
    duel.status = DuelStatus::Waiting;
    duel.pool_a = 0;
    duel.pool_b = 0;
    duel.winner = 255;
    duel.bump = ctx.bumps.duel;
    duel.escrow_bump = ctx.bumps.escrow;
    ctx.accounts.config.next_nonce = nonce.checked_add(1).ok_or(error!(ErrorCode::Overflow))?;
    Ok(())
}
