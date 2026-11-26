//! Topic 4: branchless programming. Turn an unpredictable branch into arithmetic.

// snip:branchy
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
pub fn filter_below_branchy(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        if value < limit {
            out[kept] = value;
            kept += 1;
        }
    }
    kept
}
// endsnip

// snip:branchless
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
// tidy: hot
pub fn filter_below(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        out[kept] = value;
        kept += usize::from(value < limit);
    }
    kept
}
// endsnip

// snip:unchecked
/// The safe version checks `kept < out.len()` on every store. The check can
/// never fail (`kept` is at most the number of values seen so far), but the
/// compiler cannot see that, so it stays in the loop. This version removes it.
pub fn filter_below_unchecked(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        // SAFETY: kept <= number of values already visited < values.len() <= out.len().
        unsafe { *out.get_unchecked_mut(kept) = value };
        kept += usize::from(value < limit);
    }
    kept
}
// endsnip

// snip:toolbox
/// `low <= x && x < high` with one comparison: values below `low` wrap around.
#[must_use]
pub const fn in_range(x: u32, low: u32, high: u32) -> bool {
    x.wrapping_sub(low) < high - low
}

/// A table lookup instead of a chain of comparisons.
#[must_use]
pub fn is_hex_digit(byte: u8) -> bool {
    const TABLE: [bool; 256] = {
        let mut table = [false; 256];
        let mut i = 0;
        while i < 256 {
            #[allow(clippy::cast_possible_truncation, reason = "i < 256")]
            let byte = i as u8;
            table[i] = byte.is_ascii_hexdigit();
            i += 1;
        }
        table
    };
    TABLE[usize::from(byte)]
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
#[must_use]
pub fn pick(condition: bool, a: u64, b: u64) -> u64 {
    core::hint::select_unpredictable(condition, a, b)
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
#[must_use]
pub const fn round_up_to_power_of_two(x: u32) -> u32 {
    x.next_power_of_two()
}
// endsnip

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Rng;

    #[test]
    fn branchless_matches_branchy() {
        let mut rng = Rng(3);
        for len in [0usize, 1, 2, 7, 64, 1000] {
            let values: Vec<u32> = (0..len).map(|_| rng.below(100)).collect();
            let mut a = vec![0; len];
            let mut b = vec![0; len];
            let kept_a = filter_below_branchy(&values, 50, &mut a);
            let kept_b = filter_below(&values, 50, &mut b);
            assert_eq!(kept_a, kept_b);
            assert_eq!(a[..kept_a], b[..kept_b]);
            let mut c = vec![0; len];
            let kept_c = filter_below_unchecked(&values, 50, &mut c);
            assert_eq!(a[..kept_a], c[..kept_c]);
        }
    }

    #[test]
    fn toolbox() {
        assert!(in_range(5, 5, 10));
        assert!(in_range(9, 5, 10));
        assert!(!in_range(4, 5, 10));
        assert!(!in_range(10, 5, 10));
        assert!(is_hex_digit(b'f'));
        assert!(is_hex_digit(b'0'));
        assert!(!is_hex_digit(b'g'));
        assert_eq!(pick(true, 1, 2), 1);
        assert_eq!(pick(false, 1, 2), 2);
        assert_eq!(round_up_to_power_of_two(17), 32);
    }
}
