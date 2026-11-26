//! Topic 5: SIMD with macerator. One body, compiled once per CPU feature
//! level, picked at run time.

use macerator::{Scalar, Simd, Vector, vload_partial, with_simd};

// snip:scalar
/// Reference version: the sum of every value below `limit`.
#[must_use]
pub fn sum_below_scalar(values: &[f32], limit: f32) -> f32 {
    let mut sum = 0.0;
    for &value in values {
        if value < limit {
            sum += value;
        }
    }
    sum
}
// endsnip

// snip:scalar_select
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
#[must_use]
pub fn sum_below_select(values: &[f32], limit: f32) -> f32 {
    let mut sum = 0.0;
    for &value in values {
        sum += if value < limit { value } else { 0.0 };
    }
    sum
}
// endsnip

// snip:simd
/// `S` is the backend (SSE4.2, AVX2, AVX-512, NEON, ...). `#[with_simd]`
/// generates `sum_below(values, limit)`, which detects the CPU and runs this
/// body compiled for the best backend it supports.
#[allow(
    clippy::inline_always,
    reason = "a kernel must inline into its dispatcher"
)]
#[with_simd]
pub fn sum_below<S: Simd>(values: &[f32], limit: f32) -> f32 {
    let lanes = f32::lanes::<S>();
    let limit = limit.splat::<S>();
    let zero = 0.0f32.splat::<S>();
    let mut sum = zero;

    let mut chunks = values.chunks_exact(lanes);
    for chunk in &mut chunks {
        let v = Vector::<S, f32>::load(chunk);
        // Compare gives a mask; select keeps v where it is set and 0 elsewhere.
        sum += v.lt(limit).select(v, zero);
    }

    // Tail: load the leftover elements into a zero-padded vector.
    let tail = chunks.remainder();
    // SAFETY: reads exactly `tail.len()` elements, all inside `tail`.
    let v = unsafe { vload_partial::<S, f32>(tail.as_ptr(), tail.len()) };
    sum += v.lt(limit).select(v, zero);

    sum.reduce_add() // one horizontal sum, outside the loop
}
// endsnip

// snip:find
/// Many comparisons, one branch: test a whole vector, branch only on a hit.
#[allow(
    clippy::inline_always,
    reason = "a kernel must inline into its dispatcher"
)]
#[with_simd]
pub fn find<S: Simd>(haystack: &[u32], needle: u32) -> Option<usize> {
    let lanes = u32::lanes::<S>();
    let needle_v = needle.splat::<S>();
    let mut base = 0;
    let mut chunks = haystack.chunks_exact(lanes);
    for chunk in &mut chunks {
        if Vector::<S, u32>::load(chunk).eq(needle_v).any() {
            break; // the hit is in this chunk: finish with a short scalar scan
        }
        base += lanes;
    }
    haystack[base..]
        .iter()
        .position(|&x| x == needle)
        .map(|i| base + i)
}
// endsnip

#[cfg(test)]
#[allow(clippy::float_cmp, reason = "the variants must agree bit for bit")]
mod tests {
    use super::*;
    use crate::Rng;

    #[test]
    fn simd_matches_scalar_on_every_tail_length() {
        let mut rng = Rng(5);
        for len in 0..200 {
            // Small integers: every partial sum is exact, so order cannot matter.
            let values: Vec<f32> = (0..len).map(|_| rng.below(100) as f32).collect();
            assert_eq!(
                sum_below(&values, 50.0),
                sum_below_scalar(&values, 50.0),
                "len {len}"
            );
        }
    }

    #[test]
    fn negative_limit_ignores_padding() {
        // The zero padding in the tail must not be counted when 0 < limit is false.
        let values = [-3.0f32, -1.0, 2.0];
        assert_eq!(sum_below(&values, -2.0), -3.0);
    }

    #[test]
    fn find_matches_position() {
        let mut rng = Rng(11);
        for len in 0..130 {
            let haystack: Vec<u32> = (0..len).map(|_| rng.below(50)).collect();
            for needle in [0, 7, 49, 99] {
                let expected = haystack.iter().position(|&x| x == needle);
                assert_eq!(
                    find(&haystack, needle),
                    expected,
                    "len {len} needle {needle}"
                );
            }
        }
    }
}
