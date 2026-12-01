use crate::consts::BETTING_WINDOW;
use crate::errors::ErrorCode;
use crate::state::{Config, Duel, DuelStatus};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};

#[derive(Accounts)]
pub struct Accept<'info> {
    #[account(mut)]
    pub opponent: Signer<'info>,
    #[account(
        mut,
        seeds = [b"duel", duel.creator.as_ref(), &duel.nonce.to_le_bytes()],
        bump = duel.bump,
    )]
    pub duel: Account<'info, Duel>,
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
        payer = opponent,
        associated_token::mint = mint,
        associated_token::authority = opponent,
    )]
    pub opponent_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Accept>, stake: u64) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    require!(duel.status == DuelStatus::Waiting, ErrorCode::NotWaiting);
    require!(ctx.accounts.opponent.key() != duel.creator, ErrorCode::SelfAccept);
    require!(stake == duel.stake, ErrorCode::StakeMismatch);

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.opponent_ata.to_account_info(),
                to: ctx.accounts.escrow.to_account_info(),
                authority: ctx.accounts.opponent.to_account_info(),
            },
        ),
        stake,
    )?;

    let now = Clock::get()?.unix_timestamp;
    duel.opponent = ctx.accounts.opponent.key();
    duel.start_ts = now.checked_add(BETTING_WINDOW).ok_or(error!(ErrorCode::Overflow))?;
    duel.status = DuelStatus::Upcoming;
    Ok(())
}
