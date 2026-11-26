// A benchmark that lets the compiler see through it. Lint fixture; never compiled.

use std::time::Instant;

pub fn bench(values: &[u32]) -> f64 {
    let start = Instant::now(); // expect: benchmark-without-black-box
    let total: u32 = values.iter().sum();
    let elapsed = start.elapsed().as_secs_f64();
    elapsed + f64::from(total) * 0.0
}
