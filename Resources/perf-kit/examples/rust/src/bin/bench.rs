//! Prints one CSV line per measurement: language,topic,variant,unit,value.
// tidy: allow-file(function-too-long) a benchmark driver is one flat list of measurements
#![allow(
    clippy::print_stdout,
    clippy::too_many_lines,
    clippy::cast_possible_truncation,
    clippy::let_underscore_must_use,
    reason = "a benchmark driver: one flat script over small, known values"
)]

use std::fs::File;
use std::hint::black_box;

use fundamentals::t07_measurement::bench;
use fundamentals::*;

fn report(topic: &str, variant: &str, unit: &str, value: f64) {
    println!("rust,{topic},{variant},{unit},{value:.3}");
}

/// The `count` elements of `block` that start `offset` bytes past a 4 KiB boundary.
/// Where the allocator happens to put arrays changes the timing of identical
/// machine code, so the store-and-load benchmark pins the placement.
fn at_page_offset(block: &mut [f32], offset: usize, count: usize) -> &mut [f32] {
    let address = block.as_ptr() as usize % 4096;
    let skip = ((offset + 4096 - address) % 4096) / size_of::<f32>();
    &mut block[skip..skip + count]
}

/// Number of `write` system calls this process has made so far (Linux).
fn write_syscalls() -> Option<u64> {
    let io = std::fs::read_to_string("/proc/self/io").ok()?;
    io.lines()
        .find_map(|line| line.strip_prefix("syscw: ")?.trim().parse().ok())
}

fn main() {
    let mut rng = Rng(42);

    // 1. Clean code.
    let (boxed, flat) = t01_clean_code::make_shapes(1 << 16, 1);
    report(
        "01_clean_code",
        "virtual",
        "ns/shape",
        bench(flat.len(), 50, || {
            t01_clean_code::total_area_dyn(black_box(&boxed))
        }),
    );
    report(
        "01_clean_code",
        "switch",
        "ns/shape",
        bench(flat.len(), 50, || {
            t01_clean_code::total_area_match(black_box(&flat))
        }),
    );
    report(
        "01_clean_code",
        "table",
        "ns/shape",
        bench(flat.len(), 50, || {
            t01_clean_code::total_area(black_box(&flat))
        }),
    );

    // 3. Data-oriented design.
    let mut aos = t03_data_oriented::make_particles(1 << 20, 2);
    let mut soa = t03_data_oriented::Particles::default();
    for p in &aos {
        soa.push(p);
    }
    report(
        "03_data_oriented",
        "aos",
        "ns/particle",
        bench(aos.len(), 20, || {
            t03_data_oriented::integrate_aos(black_box(&mut aos), 0.001)
        }),
    );
    report(
        "03_data_oriented",
        "soa",
        "ns/particle",
        bench(soa.len(), 20, || {
            t03_data_oriented::integrate_soa(black_box(&mut soa), 0.001)
        }),
    );

    // 4. Branchless.
    let ints: Vec<u32> = (0..1 << 16).map(|_| rng.below(100)).collect();
    let mut out = vec![0u32; ints.len()];
    report(
        "04_branchless",
        "branchy",
        "ns/element",
        bench(ints.len(), 50, || {
            t04_branchless::filter_below_branchy(
                black_box(&ints),
                black_box(50),
                black_box(&mut out[..]),
            )
        }),
    );
    report(
        "04_branchless",
        "branchless",
        "ns/element",
        bench(ints.len(), 50, || {
            t04_branchless::filter_below(black_box(&ints), black_box(50), black_box(&mut out[..]))
        }),
    );

    // 5 and 6. SIMD, then instruction-level parallelism, in cache.
    let floats: Vec<f32> = (0..1 << 12).map(|_| rng.below(100) as f32).collect();
    report(
        "05_simd",
        "scalar",
        "ns/element",
        bench(floats.len(), 200, || {
            t05_simd::sum_below_scalar(black_box(&floats), black_box(50.0))
        }),
    );
    report(
        "05_simd",
        "simd",
        "ns/element",
        bench(floats.len(), 200, || {
            t05_simd::sum_below(black_box(&floats), black_box(50.0))
        }),
    );
    report(
        "06_parallelism",
        "simd_x4",
        "ns/element",
        bench(floats.len(), 200, || {
            t06_parallelism::sum_below_x4(black_box(&floats), black_box(50.0))
        }),
    );

    // 6. Threads, out of cache.
    let big: Vec<f32> = (0..1 << 25).map(|_| rng.below(100) as f32).collect();
    report(
        "06_parallelism",
        "big_1_thread",
        "ns/element",
        bench(big.len(), 10, || {
            t06_parallelism::sum_below_parallel(black_box(&big), 50.0, 1)
        }),
    );
    report(
        "06_parallelism",
        "big_2_threads",
        "ns/element",
        bench(big.len(), 10, || {
            t06_parallelism::sum_below_parallel(black_box(&big), 50.0, 2)
        }),
    );
    drop(big);
    let iterations = 20_000_000u64;
    report(
        "06_parallelism",
        "counters_shared_line",
        "ns/increment",
        bench(iterations as usize, 5, || {
            t06_parallelism::count_shared_line(2, black_box(iterations))
        }),
    );
    report(
        "06_parallelism",
        "counters_padded",
        "ns/increment",
        bench(iterations as usize, 5, || {
            t06_parallelism::count_padded(2, black_box(iterations))
        }),
    );

    // 8. Allocation.
    let request = "The quick brown fox jumps over the lazy dog and THE other Dog";
    let requests = vec![request; 10_000];
    report(
        "08_allocation",
        "heap",
        "ns/request",
        bench(requests.len(), 30, || {
            black_box(&requests)
                .iter()
                .map(|r| t08_allocation::distinct_words_heap(r))
                .sum::<usize>()
        }),
    );
    report(
        "08_allocation",
        "arena",
        "ns/request",
        bench(requests.len(), 30, || {
            t08_allocation::serve(black_box(&requests))
        }),
    );

    // 9. Hardware-aware search, far out of cache.
    let mut sorted: Vec<u32> = (0..1 << 24).map(|_| rng.next_u64() as u32).collect();
    sorted.sort_unstable();
    let tree = t09_hardware_aware::Eytzinger::new(&sorted);
    let queries: Vec<u32> = (0..1 << 20).map(|_| rng.next_u64() as u32).collect();
    report(
        "09_hardware_aware",
        "binary_search",
        "ns/query",
        bench(queries.len(), 5, || {
            queries.iter().fold(0u64, |acc, &q| {
                acc + u64::from(
                    t09_hardware_aware::lower_bound_sorted(black_box(&sorted), q).unwrap_or(0),
                )
            })
        }),
    );
    report(
        "09_hardware_aware",
        "eytzinger",
        "ns/query",
        bench(queries.len(), 5, || {
            queries.iter().fold(0u64, |acc, &q| {
                acc + u64::from(black_box(&tree).lower_bound(q).unwrap_or(0))
            })
        }),
    );
    drop((sorted, tree));

    // 10. Working with the compiler.
    let (mut a_block, mut b_block, mut dst_block) =
        (vec![0.0f32; 5120], vec![0.0f32; 5120], vec![0.0f32; 5120]);
    let a = at_page_offset(&mut a_block, 0, 1 << 12);
    let b = at_page_offset(&mut b_block, 1344, 1 << 12);
    let dst = at_page_offset(&mut dst_block, 2688, 1 << 12);
    for i in 0..a.len() {
        a[i] = i as f32;
        b[i] = i as f32;
    }
    let (a, b) = (&*a, &*b);
    let words = vec![3u64; 1 << 12];
    let mut stats = t10_compiler::Stats { total: 0 };
    report(
        "10_compiler",
        "member_accumulator",
        "ns/element",
        bench(words.len(), 500, || {
            black_box(&mut stats).add_all_field(black_box(&words))
        }),
    );
    report(
        "10_compiler",
        "local_accumulator",
        "ns/element",
        bench(words.len(), 500, || {
            black_box(&mut stats).add_all(black_box(&words))
        }),
    );
    report(
        "10_compiler",
        "indexed",
        "ns/element",
        bench(a.len(), 500, || {
            t10_compiler::scale_add_indexed(
                black_box(&mut *dst),
                black_box(a),
                black_box(b),
                black_box(3.0),
            )
        }),
    );
    report(
        "10_compiler",
        "proved",
        "ns/element",
        bench(a.len(), 500, || {
            t10_compiler::scale_add(
                black_box(&mut *dst),
                black_box(a),
                black_box(b),
                black_box(3.0),
            )
        }),
    );

    // Leveled variants: same work, written so every compiler finds the fast form.
    report(
        "05_simd",
        "scalar_select",
        "ns/element",
        bench(floats.len(), 200, || {
            t05_simd::sum_below_select(black_box(&floats), black_box(50.0))
        }),
    );
    report(
        "04_branchless",
        "branchless_leveled",
        "ns/element",
        bench(ints.len(), 50, || {
            t04_branchless::filter_below_unchecked(
                black_box(&ints),
                black_box(50),
                black_box(&mut out[..]),
            )
        }),
    );
    report(
        "10_compiler",
        "proved_fused",
        "ns/element",
        bench(a.len(), 500, || {
            t10_compiler::scale_add_fused(
                black_box(&mut *dst),
                black_box(a),
                black_box(b),
                black_box(3.0),
            )
        }),
    );

    // 12. I/O: time and number of write system calls for one million lines.
    let lines = 1_000_000u32;
    for (variant, buffered) in [("unbuffered", false), ("buffered", true)] {
        let before = write_syscalls();
        let ns = bench(lines as usize, 3, || {
            let file = File::create("/dev/null").expect("open /dev/null");
            if buffered {
                t12_io::write_lines(file, lines)
            } else {
                t12_io::write_lines_unbuffered(file, lines)
            }
        });
        report("12_io", variant, "ns/line", ns);
        if let (Some(before), Some(after)) = (before, write_syscalls()) {
            report(
                "12_io",
                variant,
                "write_syscalls/run",
                (after - before) as f64 / 3.0,
            );
        }
    }
}
