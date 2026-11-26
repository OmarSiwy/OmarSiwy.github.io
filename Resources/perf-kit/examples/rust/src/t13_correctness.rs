//! Topic 13: correctness tooling. Every fast version keeps its slow twin,
//! and a test hammers the two against each other.

use crate::t04_branchless::{filter_below, filter_below_branchy};

// snip:asserts
/// Assertions state the contract on the way in and check the result on the
/// way out. They cost one predictable branch each and turn silent corruption
/// into a crash at the line that caused it.
pub fn filter_below_checked(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(
        out.len() >= values.len(),
        "out must have room for every value"
    );
    let kept = filter_below(values, limit, out);
    assert!(kept <= values.len());
    debug_assert!(out[..kept].iter().all(|&value| value < limit));
    kept
}
// endsnip

// snip:differential
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug. `cargo fuzz` and the unit test below both call it.
pub fn check_filter(bytes: &[u8]) {
    let Some((&limit, rest)) = bytes.split_first() else {
        return;
    };
    let values: Vec<u32> = rest.iter().map(|&byte| u32::from(byte)).collect();
    let mut fast = vec![0; values.len()];
    let mut slow = vec![0; values.len()];
    let kept_fast = filter_below_checked(&values, u32::from(limit), &mut fast);
    let kept_slow = filter_below_branchy(&values, u32::from(limit), &mut slow);
    assert_eq!(fast[..kept_fast], slow[..kept_slow]);
}
// endsnip

#[cfg(test)]
#[allow(
    clippy::cast_possible_truncation,
    reason = "test data: values are below 256"
)]
mod tests {
    use super::*;
    use crate::Rng;

    #[test]
    fn differential_on_random_inputs() {
        let mut rng = Rng(13);
        for _ in 0..2000 {
            let len = rng.below(300) as usize;
            let bytes: Vec<u8> = (0..len).map(|_| rng.below(256) as u8).collect();
            check_filter(&bytes);
        }
    }

    #[test]
    #[should_panic(expected = "room for every value")]
    fn precondition_is_enforced() {
        let mut out = [0u32; 1];
        filter_below_checked(&[1, 2], 5, &mut out);
    }
}
