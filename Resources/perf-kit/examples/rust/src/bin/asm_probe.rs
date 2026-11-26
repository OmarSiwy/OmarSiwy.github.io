//! Never-inlined wrappers, so each example can be read in isolation:
//! `cargo rustc --profile asm --bin asm_probe -- --emit asm`.
// tidy: allow-file(line-too-long) one probe per line reads as a table
#![allow(
    clippy::print_stdout,
    clippy::missing_const_for_fn,
    reason = "probes exist to be read as assembly, not to be good library code"
)]

use fundamentals::*;

macro_rules! probe {
    ($name:ident ( $($arg:ident : $ty:ty),* ) -> $ret:ty = $body:expr) => {
        #[unsafe(no_mangle)]
        #[inline(never)]
        pub fn $name($($arg: $ty),*) -> $ret {
            $body
        }
    };
}

probe!(probe_scale_add_indexed(d: &mut [f32], a: &[f32], b: &[f32], k: f32) -> () = t10_compiler::scale_add_indexed(d, a, b, k));
probe!(probe_scale_add(d: &mut [f32], a: &[f32], b: &[f32], k: f32) -> () = t10_compiler::scale_add(d, a, b, k));
probe!(probe_add_all(s: &mut t10_compiler::Stats, v: &[u64]) -> () = s.add_all(v));
probe!(probe_add_all_field(s: &mut t10_compiler::Stats, v: &[u64]) -> () = s.add_all_field(v));
probe!(probe_bucket(x: u32) -> u32 = t10_compiler::bucket(x));
probe!(probe_filter_branchy(v: &[u32], l: u32, o: &mut [u32]) -> usize = t04_branchless::filter_below_branchy(v, l, o));
probe!(probe_filter_unchecked(v: &[u32], l: u32, o: &mut [u32]) -> usize = t04_branchless::filter_below_unchecked(v, l, o));
probe!(probe_filter_branchless(v: &[u32], l: u32, o: &mut [u32]) -> usize = t04_branchless::filter_below(v, l, o));
probe!(probe_in_range(x: u32, lo: u32, hi: u32) -> bool = t04_branchless::in_range(x, lo, hi));
probe!(probe_pick(c: bool, a: u64, b: u64) -> u64 = t04_branchless::pick(c, a, b));
probe!(probe_area_table(s: &[t01_clean_code::ShapeData]) -> f32 = t01_clean_code::total_area(s));
probe!(probe_area_match(s: &[t01_clean_code::ShapeData]) -> f32 = t01_clean_code::total_area_match(s));
probe!(probe_sum_scalar(v: &[f32], l: f32) -> f32 = t05_simd::sum_below_scalar(v, l));
probe!(probe_integrate_aos(p: &mut [t03_data_oriented::Particle], dt: f32) -> () = t03_data_oriented::integrate_aos(p, dt));
probe!(probe_integrate_soa(p: &mut t03_data_oriented::Particles, dt: f32) -> () = t03_data_oriented::integrate_soa(p, dt));
probe!(probe_lower_bound(t: &t09_hardware_aware::Eytzinger, x: u32) -> Option<u32> = t.lower_bound(x));

fn main() {
    // Reference every probe so the linker keeps them.
    let mut d = [0.0f32; 4];
    probe_scale_add_indexed(&mut d, &[1.0; 4], &[2.0; 4], 3.0);
    probe_scale_add(&mut d, &[1.0; 4], &[2.0; 4], 3.0);
    let mut s = t10_compiler::Stats { total: 0 };
    probe_add_all(&mut s, &[1, 2]);
    probe_add_all_field(&mut s, &[1, 2]);
    let mut o = [0u32; 2];
    let n = probe_filter_branchy(&[1, 9], 5, &mut o)
        + probe_filter_unchecked(&[1, 9], 5, &mut o)
        + probe_filter_branchless(&[1, 9], 5, &mut o);
    let tree = t09_hardware_aware::Eytzinger::new(&[1, 2, 3]);
    let (_, flat) = t01_clean_code::make_shapes(4, 1);
    let mut aos = t03_data_oriented::make_particles(4, 1);
    let mut soa = t03_data_oriented::Particles::default();
    probe_integrate_aos(&mut aos, 0.5);
    probe_integrate_soa(&mut soa, 0.5);
    println!(
        "{} {} {} {} {} {} {} {} {:?}",
        d[0],
        s.total,
        n,
        probe_bucket(9000),
        probe_in_range(1, 0, 2),
        probe_pick(true, 1, 2),
        probe_area_table(&flat) + probe_area_match(&flat),
        probe_sum_scalar(&[1.0], 2.0),
        probe_lower_bound(&tree, 2),
    );
}
