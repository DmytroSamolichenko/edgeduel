use crate::equity::spectator_payout;
use crate::errors::ErrorCode;
use crate::state::{Bet, Config, Duel, DuelStatus};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(
        seeds = [b"duel", duel.creator.as_ref(), &duel.nonce.to_le_bytes()],
        bump = duel.bump,
    )]
    pub duel: Account<'info, Duel>,
    #[account(
        mut,
        seeds = [b"bet", duel.key().as_ref(), bettor.key().as_ref()],
        bump = bet.bump,
        has_one = bettor,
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

pub fn handler(ctx: Context<Claim>) -> Result<()> {
    let bet = &mut ctx.accounts.bet;
    require!(!bet.claimed, ErrorCode::AlreadyClaimed);
    let duel = &ctx.accounts.duel;
    require!(
        duel.status == DuelStatus::Settled || duel.status == DuelStatus::Drawn,
        ErrorCode::NotFinished
    );
    let drawn = duel.status == DuelStatus::Drawn;
    if !drawn && duel.winner != bet.side {
        return err!(ErrorCode::NothingToClaim);
    }
    let total = duel.pool_a.checked_add(duel.pool_b).ok_or(error!(ErrorCode::Overflow))?;
    let side_pool = if bet.side == 0 { duel.pool_a } else { duel.pool_b };
    let payout = spectator_payout(bet.amount, side_pool, total, ctx.accounts.config.fee_bps as u64, drawn)?;
    require!(payout > 0, ErrorCode::NothingToClaim);

    let bump = duel.bump;
    let nonce = duel.nonce.to_le_bytes();
    let creator = duel.creator;
    let seeds: &[&[u8]] = &[b"duel", creator.as_ref(), nonce.as_ref(), &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.escrow.to_account_info(),
                to: ctx.accounts.bettor_ata.to_account_info(),
                authority: ctx.accounts.duel.to_account_info(),
            },
            &[seeds],
        ),
        payout,
    )?;
    bet.claimed = true;
    Ok(())
}
