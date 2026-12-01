use crate::consts::{MAX_PRICE_AGE, PRICE_EXPONENT};
use crate::equity::scale_price;
use crate::errors::ErrorCode;
use crate::state::{Duel, DuelStatus};
use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

#[derive(Accounts)]
pub struct Start<'info> {
    pub caller: Signer<'info>,
    #[account(
        mut,
        seeds = [b"duel", duel.creator.as_ref(), &duel.nonce.to_le_bytes()],
        bump = duel.bump,
    )]
    pub duel: Account<'info, Duel>,
    pub price_update: Account<'info, PriceUpdateV2>,
}

pub fn handler(ctx: Context<Start>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let now = Clock::get()?.unix_timestamp;
    require!(duel.status == DuelStatus::Upcoming, ErrorCode::NotUpcoming);
    require!(now >= duel.start_ts, ErrorCode::TooEarly);
    let feed = crate::consts::feed_id(duel.market);
    let price = ctx
        .accounts
        .price_update
        .get_price_no_older_than(&Clock::get()?, MAX_PRICE_AGE, &feed)
        .map_err(|_| error!(ErrorCode::BadPrice))?;
    let scaled = scale_price(price.price, price.exponent, PRICE_EXPONENT)?;
    require!(scaled <= i64::MAX as i128, ErrorCode::Overflow);
    duel.entry_price = scaled as i64;
    duel.entry_exponent = PRICE_EXPONENT;
    duel.status = DuelStatus::Live;
    Ok(())
}
