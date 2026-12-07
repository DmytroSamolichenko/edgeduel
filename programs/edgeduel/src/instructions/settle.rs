use crate::consts::{MAX_PRICE_AGE, PRICE_EXPONENT};
use crate::equity::{equities, is_draw, scale_price};
use crate::errors::ErrorCode;
use crate::state::{Duel, DuelStatus};
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, Transfer},
};
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    #[account(
        mut,
        seeds = [b"duel", duel.creator.as_ref(), &duel.nonce.to_le_bytes()],
        bump = duel.bump,
    )]
    pub duel: Account<'info, Duel>,
    /// CHECK: stored on the duel. Receives a refund, the bank, or nothing.
    #[account(constraint = creator.key() == duel.creator)]
    pub creator: UncheckedAccount<'info>,
    /// CHECK: stored on the duel. Receives a refund, the bank, or nothing.
    #[account(constraint = opponent.key() == duel.opponent)]
    pub opponent: UncheckedAccount<'info>,
    pub price_update: Account<'info, PriceUpdateV2>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [b"escrow", duel.key().as_ref()],
        bump = duel.escrow_bump,
    )]
    pub escrow: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = caller,
        associated_token::mint = mint,
        associated_token::authority = creator,
    )]
    pub creator_ata: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = caller,
        associated_token::mint = mint,
        associated_token::authority = opponent,
    )]
    pub opponent_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Settle>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let bump = ctx.accounts.duel.bump;
    let nonce = ctx.accounts.duel.nonce.to_le_bytes();
    let creator_key = ctx.accounts.duel.creator;
    let stake = ctx.accounts.duel.stake;
    let margin = ctx.accounts.duel.margin;
    let leverage = ctx.accounts.duel.leverage;
    let entry = ctx.accounts.duel.entry_price as i128;
    let market = ctx.accounts.duel.market;
    let start_ts = ctx.accounts.duel.start_ts;
    let duration = ctx.accounts.duel.duration;
    require!(ctx.accounts.duel.status == DuelStatus::Live, ErrorCode::NotLive);
    let end = start_ts.checked_add(duration).ok_or(error!(ErrorCode::Overflow))?;
    require!(now >= end, ErrorCode::TooEarlySettle);

    let feed = crate::consts::feed_id(market);
    let price = ctx
        .accounts
        .price_update
        .get_price_no_older_than(&Clock::get()?, MAX_PRICE_AGE, &feed)
        .map_err(|_| error!(ErrorCode::BadPrice))?;
    let mark = scale_price(price.price, price.exponent, PRICE_EXPONENT)?;
    require!(mark <= i64::MAX as i128, ErrorCode::Overflow);
    let (equity_a, equity_b) = equities(margin, leverage, entry, mark)?;

    let seeds: &[&[u8]] = &[b"duel", creator_key.as_ref(), nonce.as_ref(), &[bump]];
    let token_program = ctx.accounts.token_program.key();
    let (winner, status) = if is_draw(equity_a, equity_b) {
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.creator_ata.to_account_info(),
                    authority: ctx.accounts.duel.to_account_info(),
                },
                &[seeds],
            ),
            stake,
        )?;
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.opponent_ata.to_account_info(),
                    authority: ctx.accounts.duel.to_account_info(),
                },
                &[seeds],
            ),
            stake,
        )?;
        (255u8, DuelStatus::Drawn)
    } else if equity_a > equity_b {
        let bank = stake.checked_mul(2).ok_or(error!(ErrorCode::Overflow))?;
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.creator_ata.to_account_info(),
                    authority: ctx.accounts.duel.to_account_info(),
                },
                &[seeds],
            ),
            bank,
        )?;
        (0u8, DuelStatus::Settled)
    } else {
        let bank = stake.checked_mul(2).ok_or(error!(ErrorCode::Overflow))?;
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.opponent_ata.to_account_info(),
                    authority: ctx.accounts.duel.to_account_info(),
                },
                &[seeds],
            ),
            bank,
        )?;
        (1u8, DuelStatus::Settled)
    };

    let duel = &mut ctx.accounts.duel;
    duel.exit_price = mark as i64;
    duel.exit_exponent = PRICE_EXPONENT;
    duel.winner = winner;
    duel.status = status;
    Ok(())
}
