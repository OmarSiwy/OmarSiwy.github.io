//! Topic 7: measurement. A benchmark harness small enough to trust.

use std::hint::black_box;
use std::time::Instant;

// snip:bench
/// Runs `work` `runs` times and returns the fastest run in nanoseconds per
/// element. Noise only ever adds time, so the minimum is the best estimate.
pub fn bench<R>(elements: usize, runs: u32, mut work: impl FnMut() -> R) -> f64 {
    assert!(elements > 0);
    assert!(runs > 0);
    let mut best = f64::INFINITY;
    for _ in 0..runs {
        let start = Instant::now();
        black_box(work()); // the result is "used": the call cannot be deleted
        best = best.min(start.elapsed().as_nanos() as f64);
    }
    best / elements as f64
}
// endsnip

// snip:bench_use
/// `black_box` on the inputs stops the compiler from specializing the code
/// for values it can see at compile time.
#[must_use]
pub fn example(values: &[f32]) -> f64 {
    bench(values.len(), 30, || {
        crate::t05_simd::sum_below(black_box(values), black_box(50.0))
    })
}
// endsnip

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bench_returns_a_positive_time() {
        let values = vec![1.0f32; 4096];
        let ns = example(&values);
        assert!(ns.is_finite());
        assert!(ns >= 0.0);
    }
}
