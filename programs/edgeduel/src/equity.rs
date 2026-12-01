use crate::consts::DRAW_THRESHOLD;
use crate::errors::ErrorCode;
use anchor_lang::prelude::*;

pub fn valid_leverage(v: u8) -> bool {
    matches!(v, 3 | 5 | 10 | 20)
}

pub fn scale_price(price: i64, exponent: i32, target: i32) -> Result<i128> {
    require!(price > 0, ErrorCode::BadPrice);
    let mut value = price as i128;
    if exponent < target {
        let steps = (target - exponent) as u32;
        for _ in 0..steps {
            value /= 10;
        }
    } else if exponent > target {
        let steps = (exponent - target) as u32;
        for _ in 0..steps {
            value = value.checked_mul(10).ok_or(error!(ErrorCode::Overflow))?;
        }
    }
    require!(value > 0, ErrorCode::BadPrice);
    Ok(value)
}

pub fn pnl(sign: i8, margin: u64, leverage: u8, entry: i128, mark: i128) -> Result<i128> {
    require!(entry > 0, ErrorCode::BadPrice);
    let delta = mark.checked_sub(entry).ok_or(error!(ErrorCode::Overflow))?;
    let raw = (margin as i128)
        .checked_mul(leverage as i128)
        .ok_or(error!(ErrorCode::Overflow))?
        .checked_mul(delta)
        .ok_or(error!(ErrorCode::Overflow))?
        / entry;
    Ok(raw * (sign as i128))
}

pub fn equities(margin: u64, leverage: u8, entry: i128, mark: i128) -> Result<(i128, i128)> {
    let a = (margin as i128)
        .checked_add(pnl(1, margin, leverage, entry, mark)?)
        .ok_or(error!(ErrorCode::Overflow))?;
    let b = (margin as i128)
        .checked_add(pnl(-1, margin, leverage, entry, mark)?)
        .ok_or(error!(ErrorCode::Overflow))?;
    Ok((a, b))
}

pub fn is_draw(equity_a: i128, equity_b: i128) -> bool {
    let diff = if equity_a >= equity_b { equity_a - equity_b } else { equity_b - equity_a };
    diff < DRAW_THRESHOLD as i128
}

pub fn spectator_payout(amount: u64, side_pool: u64, total: u64, fee_bps: u64, drawn: bool) -> Result<u64> {
    if drawn {
        return Ok(amount);
    }
    require!(side_pool > 0, ErrorCode::NothingToClaim);
    let fee = total
        .checked_mul(fee_bps)
        .ok_or(error!(ErrorCode::Overflow))?
        / 10_000;
    let distributable = total.checked_sub(fee).ok_or(error!(ErrorCode::Overflow))?;
    let payout = (amount as u128)
        .checked_mul(distributable as u128)
        .ok_or(error!(ErrorCode::Overflow))?
        / (side_pool as u128);
    Ok(payout as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_price_is_a_draw() {
        let (a, b) = equities(1_000_000_000, 10, 1_000_000, 1_000_000).unwrap();
        assert!(is_draw(a, b));
        assert_eq!(a, b);
    }

    #[test]
    fn under_one_cent_is_a_draw_and_one_cent_is_not() {
        let margin = 1_000_000_000u64;
        // margin * leverage / entry = 10, so a 500-tick move is a one-cent equity gap.
        let entry = 1_000_000_000i128;
        let (draw_a, draw_b) = equities(margin, 10, entry, entry + 499).unwrap();
        assert!(is_draw(draw_a, draw_b));
        let (win_a, win_b) = equities(margin, 10, entry, entry + 500).unwrap();
        assert!(!is_draw(win_a, win_b));
        assert!(win_a > win_b);
    }

    #[test]
    fn higher_mark_makes_the_long_win() {
        let (a, b) = equities(1_000_000_000, 10, 100, 110).unwrap();
        assert!(!is_draw(a, b));
        assert!(a > b);
    }

    #[test]
    fn lower_mark_makes_the_short_win() {
        let (a, b) = equities(1_000_000_000, 10, 100, 90).unwrap();
        assert!(b > a);
    }

    #[test]
    fn fee_comes_only_from_the_spectator_pool() {
        let stake = 25_000_000u64;
        let bank = stake * 2;
        assert_eq!(bank, 50_000_000);
        let side = 10_000_000u64;
        let total = 40_000_000u64;
        let payout = spectator_payout(side, side, total, 500, false).unwrap();
        assert_eq!(payout, 38_000_000);
        assert_eq!(spectator_payout(side, side, total, 500, true).unwrap(), side);
    }
}
