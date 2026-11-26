//! Same loop, same machine code, different array placement.
// tidy: allow-file(print-in-loop, missing-assertion) a seven-line experiment report
#![allow(clippy::print_stdout, reason = "a seven-line experiment report")]
use fundamentals::{t07_measurement::bench, t10_compiler::scale_add_fused};
use std::hint::black_box;

fn main() {
    let n = 1 << 12;
    let a: Vec<f32> = (0..n).map(|i| i as f32).collect();
    let b = a.clone();
    // One big block for dst, so its start can be shifted relative to a and b.
    let mut block = vec![0.0f32; n + 2048];
    for shift in [0usize, 4, 16, 64, 256, 512, 1024] {
        let base = block.as_ptr() as usize;
        // Choose the offset so (dst - a) mod 4096 == shift * 4 bytes.
        let want = (a.as_ptr() as usize + shift * 4) % 4096;
        let skip = ((want + 4096 - base % 4096) % 4096) / 4;
        let dst = &mut block[skip..skip + n];
        let ns = bench(n, 2000, || {
            scale_add_fused(black_box(dst), black_box(&a), black_box(&b), black_box(3.0))
        });
        println!(
            "dst-a mod 4096 = {:4}  dst-b mod 4096 = {:4}  {:.3} ns/element",
            (dst.as_ptr() as usize).wrapping_sub(a.as_ptr() as usize) % 4096,
            (dst.as_ptr() as usize).wrapping_sub(b.as_ptr() as usize) % 4096,
            ns
        );
    }
}
