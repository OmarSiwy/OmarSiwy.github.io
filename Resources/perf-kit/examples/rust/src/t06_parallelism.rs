//! Topic 6: parallelism. First inside one core, then across cores.

use core::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use macerator::{Scalar, Simd, Vector, with_simd};

use crate::t05_simd::sum_below;

// snip:ilp
/// Four accumulators: four additions in flight at once instead of one.
#[allow(
    clippy::inline_always,
    reason = "a kernel must inline into its dispatcher"
)]
// tidy: hot
#[with_simd]
pub fn sum_below_x4<S: Simd>(values: &[f32], limit: f32) -> f32 {
    let lanes = f32::lanes::<S>();
    let limit_v = limit.splat::<S>();
    let zero = 0.0f32.splat::<S>();
    let mut sums = [zero; 4]; // independent dependency chains

    let mut blocks = values.chunks_exact(4 * lanes);
    for block in &mut blocks {
        for (sum, chunk) in sums.iter_mut().zip(block.chunks_exact(lanes)) {
            let v = Vector::<S, f32>::load(chunk);
            *sum += v.lt(limit_v).select(v, zero);
        }
    }

    let total = (sums[0] + sums[1]) + (sums[2] + sums[3]);
    total.reduce_add() + sum_below(blocks.remainder(), limit)
}
// endsnip

// snip:threads
/// Workers claim blocks through one shared atomic cursor and keep their
/// running total private. Nothing is written to shared memory in the loop.
#[must_use]
pub fn sum_below_parallel(values: &[f32], limit: f32, threads: usize) -> f32 {
    const BLOCK: usize = 1 << 16; // 256 KiB of f32: stays in a core's own cache
    assert!(threads > 0);
    let cursor = AtomicUsize::new(0);

    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                scope.spawn(|| {
                    let mut local = 0.0f32;
                    // Bounded: ends when the cursor passes the end of `values`.
                    loop {
                        let start = cursor.fetch_add(BLOCK, Ordering::Relaxed);
                        if start >= values.len() {
                            break local;
                        }
                        let end = values.len().min(start + BLOCK);
                        local += sum_below_x4(&values[start..end], limit);
                    }
                })
            })
            .collect();
        workers
            .into_iter()
            .map(|worker| worker.join().expect("worker panicked"))
            .sum()
    })
}
// endsnip

// snip:padded
/// When threads must write shared slots, give each slot its own cache line.
#[repr(align(64))]
pub struct PaddedCounter(pub AtomicU64);
// endsnip

/// Each thread bumps its own counter `iterations` times. With `PaddedCounter`
/// the slots are 64 bytes apart; with bare `AtomicU64` they share a line.
#[must_use]
pub fn count_padded(threads: usize, iterations: u64) -> u64 {
    assert!(threads > 0);
    let slots: Vec<PaddedCounter> = (0..threads)
        .map(|_| PaddedCounter(AtomicU64::new(0)))
        .collect();
    std::thread::scope(|scope| {
        for slot in &slots {
            scope.spawn(move || {
                for _ in 0..iterations {
                    slot.0.fetch_add(1, Ordering::Relaxed);
                }
            });
        }
    });
    slots
        .iter()
        .map(|slot| slot.0.load(Ordering::Relaxed))
        .sum()
}

#[must_use]
pub fn count_shared_line(threads: usize, iterations: u64) -> u64 {
    assert!(threads > 0);
    // tidy: allow(atomic-array-unpadded) the "before" half of the example
    let slots: Vec<AtomicU64> = (0..threads).map(|_| AtomicU64::new(0)).collect();
    std::thread::scope(|scope| {
        for slot in &slots {
            scope.spawn(move || {
                for _ in 0..iterations {
                    slot.fetch_add(1, Ordering::Relaxed);
                }
            });
        }
    });
    slots.iter().map(|slot| slot.load(Ordering::Relaxed)).sum()
}

#[cfg(test)]
#[allow(clippy::float_cmp, reason = "the variants must agree bit for bit")]
mod tests {
    use super::*;
    use crate::{Rng, t05_simd::sum_below_scalar};

    #[test]
    fn all_versions_agree() {
        let mut rng = Rng(8);
        for len in [0usize, 1, 63, 64, 65, 1000, 200_000] {
            // Small integers keep every partial sum exact in f32 (total < 2^24).
            let values: Vec<f32> = (0..len).map(|_| rng.below(100) as f32).collect();
            let expected = sum_below_scalar(&values, 50.0);
            assert_eq!(sum_below_x4(&values, 50.0), expected, "x4 len {len}");
            assert_eq!(
                sum_below_parallel(&values, 50.0, 3),
                expected,
                "parallel len {len}"
            );
        }
    }

    #[test]
    fn counters_count() {
        assert_eq!(count_padded(2, 10_000), 20_000);
        assert_eq!(count_shared_line(2, 10_000), 20_000);
        assert_eq!(align_of::<PaddedCounter>(), 64);
    }
}
