# Rust

Compiled and tested on Rust 1.99.1, edition 2024. `as_chunks` needs 1.88, `cold_path` needs 1.95.

The compiler vectorizes plain loops over slices, and vectorizes the block form with no crate, no nightly feature and no `unsafe`. Iterators and indexing compile equally well in simple loops, so pick the one that reads better. A bounds check that depends on the data, like `out[kept]` below, stays in the loop and costs a little; that is the price of safe code and usually worth paying.

## A complete file

```rust
//! Readings: raw samples → totals, kept samples and the first alarm.
//!
//! Contents:
//! - `pub struct SensorId`, `SensorId::NONE`, `SensorId::parse(text: &str) -> Result<SensorId, NotAnId>`
//! - `pub struct NotAnId`
//! - `pub struct Totals`, `Totals::add(&mut self, counts: &[u32])`
//! - `pub fn sum(values: &[f32]) -> f64`
//! - `pub fn first_above(values: &[f32], limit: f32) -> Option<usize>`
//! - `pub fn keep_below(values: &[f32], limit: f32, out: &mut [f32]) -> usize`
//! - `pub fn scale(out: &mut [f32], values: &[f32], gain: f32)`

/// Row in the sensor table.
#[repr(transparent)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SensorId(u32);

/// The text was not a decimal below `u32::MAX`.
#[derive(Debug, PartialEq, Eq)]
pub struct NotAnId;

#[derive(Default)]
pub struct Totals {
    pub samples: u64,
}

/// Returns the sum of `values`, with the same bits on every CPU.
pub fn sum(values: &[f32]) -> f64 {
    let (chunks, tail) = values.as_chunks::<{ block::<f64>() }>();
    let mut totals = [0.0f64; block::<f64>()];
    for chunk in chunks {
        for (total, &value) in totals.iter_mut().zip(chunk) {
            *total += f64::from(value);
        }
    }
    totals.iter().sum::<f64>() + tail.iter().copied().map(f64::from).sum::<f64>()
}

/// Returns the index of the first value above `limit`.
pub fn first_above(values: &[f32], limit: f32) -> Option<usize> {
    let (chunks, _) = values.as_chunks::<{ block::<f32>() }>();
    let is_clear = |chunk: &&[f32; block::<f32>()]| {
        !chunk
            .iter()
            .fold(false, |hit, &value| hit | (value > limit))
    };
    let clear = chunks.iter().take_while(is_clear).count() * block::<f32>();
    // The plain search finds the element in the first block that hit, or searches the tail.
    values[clear..]
        .iter()
        .position(|&value| value > limit)
        .map(|at| clear + at)
}

/// Copies every value below `limit` to `out`, in order, and returns how many.
/// Writes up to `values.len()` elements.
///
/// # Panics
///
/// Panics if `out` is shorter than `values`.
pub fn keep_below(values: &[f32], limit: f32, out: &mut [f32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        out[kept] = value;
        kept += usize::from(value < limit);
    }
    kept
}

/// # Panics
///
/// Panics if the lengths differ.
pub fn scale(out: &mut [f32], values: &[f32], gain: f32) {
    assert_eq!(out.len(), values.len());
    for (o, value) in out.iter_mut().zip(values) {
        *o = value * gain;
    }
}

impl SensorId {
    /// Marks "no sensor" without the extra bytes of `Option<u32>`.
    pub const NONE: SensorId = SensorId(u32::MAX);

    /// # Errors
    ///
    /// Returns [`NotAnId`] if `text` is not a decimal below `u32::MAX`.
    pub fn parse(text: &str) -> Result<SensorId, NotAnId> {
        match text.parse().map(SensorId) {
            Ok(id) if id != SensorId::NONE => Ok(id),
            _ => Err(NotAnId),
        }
    }
}

impl Totals {
    pub fn add(&mut self, counts: &[u32]) {
        self.samples += counts.iter().map(|&count| u64::from(count)).sum::<u64>();
    }
}

// ---- private ----

/// Elements in a block: 128 bytes of `T`. The compiler splits it across the registers it has.
const fn block<T>() -> usize {
    128 / size_of::<T>()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn block_forms_match_the_plain_loops_at_every_length() {
        let mut seed = 1u32;
        let values: Vec<f32> = std::iter::repeat_with(|| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) as f32 / (1 << 24) as f32
        })
        .take(3 * block::<f32>() + 1)
        .collect();
        for len in 0..=values.len() {
            let input = &values[..len];
            let total: f64 = input.iter().copied().map(f64::from).sum();
            assert!((sum(input) - total).abs() < 1e-9);
            assert_eq!(
                first_above(input, 0.9),
                input.iter().position(|&value| value > 0.9)
            );

            let want: Vec<f32> = input.iter().copied().filter(|&value| value < 0.5).collect();
            let mut out = vec![0.0; len];
            let kept = keep_below(input, 0.5, &mut out);
            assert_eq!(out[..kept], want);

            scale(&mut out, input, 3.0);
            assert!(out.iter().zip(input).all(|(&o, &value)| o == value * 3.0));
        }
    }

    #[test]
    fn sum_stays_exact_over_a_long_input() {
        assert_eq!(sum(&vec![88.5; 5_000_000]), 88.5 * 5_000_000.0);
    }

    #[test]
    fn totals_and_ids() {
        let mut totals = Totals::default();
        totals.add(&[1, 2, 3]);
        assert_eq!(totals.samples, 6);
        assert_eq!(SensorId::parse("7"), Ok(SensorId(7)));
        assert_eq!(SensorId::parse("4294967295"), Err(NotAnId));
    }
}
```

## Other forms

```rust
use std::hint::select_unpredictable;
use std::sync::atomic::AtomicU64;

// Data: one array per field, narrow fields with stated ranges.
#[derive(Default)]
struct Parts {
    x: Vec<f32>,
    dx: Vec<f32>,
    hp: Vec<u16>, // 0..=1000
}

fn step(parts: &mut Parts, dt: f32) {
    assert_eq!(parts.x.len(), parts.dx.len());
    for (x, dx) in parts.x.iter_mut().zip(&parts.dx) {
        *x += dx * dt;
    }
}

// Data: flags as a bitset, visited a word at a time.
fn sum_flagged(flags: &[u64], values: &[u32]) -> u64 {
    assert_eq!(flags.len(), values.len().div_ceil(64));
    let mut total = 0;
    for (word_at, &word) in flags.iter().enumerate() {
        let mut left = word;
        while left != 0 {
            total += u64::from(values[word_at * 64 + left.trailing_zeros() as usize]);
            left &= left - 1; // clears the lowest set bit
        }
    }
    total
}

// Data: per-thread slots, each on its own cache line (128 covers x86-64 and AArch64).
#[repr(align(128))]
#[derive(Default)]
struct Slot(AtomicU64);
const _: () = assert!(size_of::<Slot>() == 128);

// Loops: the next address is known early, so ask for it early. `rows` can be larger than the cache.
const AHEAD: usize = 16; // elements between the request and the use

fn price_all(orders: &[u32], rows: &[[f64; 8]], prices: &mut [f64]) {
    assert_eq!(prices.len(), orders.len());
    for (i, (&order, price)) in orders.iter().zip(prices).enumerate() {
        prefetch(&rows[orders[(i + AHEAD).min(orders.len() - 1)] as usize]);
        *price = rows[order as usize]
            .iter()
            .fold(0.0, |value, c| value * 0.5 + c);
    }
}

// Loops: each step finds the next address, so 16 searches advance together, one step each.
/// Writes, for each key, how many entries of the sorted `table` are below it.
fn locate_all(table: &[f64], keys: &[f64], below: &mut [u32]) {
    assert!(u32::try_from(table.len()).is_ok());
    assert_eq!(below.len(), keys.len());
    for (keys, below) in keys.chunks(16).zip(below.chunks_mut(16)) {
        locate_group(table, keys, below);
    }
}

fn locate_group(table: &[f64], keys: &[f64], below: &mut [u32]) {
    below.fill(0);
    if table.is_empty() {
        return;
    }
    // Every key's answer stays within `left` entries of its `below`.
    let mut left = table.len();
    while left > 1 {
        let half = left / 2;
        left -= half;
        for (key, at) in keys.iter().zip(&mut *below) {
            // A plain `if` here compiles to a branch, which is 5 times slower on small tables.
            let is_after = table[*at as usize + half - 1] < *key;
            *at += select_unpredictable(is_after, half as u32, 0);
            prefetch(&table[*at as usize + left / 2]);
        }
    }
    for (key, at) in keys.iter().zip(below) {
        *at += u32::from(table[*at as usize] < *key);
    }
}

/// Asks the CPU to load `at` soon. Does nothing on targets without a stable intrinsic.
#[inline(always)]
fn prefetch<T>(at: &T) {
    #[cfg(target_arch = "x86_64")]
    {
        use std::arch::x86_64::{_MM_HINT_T0, _mm_prefetch};
        // SAFETY: a prefetch is a hint. It changes no memory and cannot fault.
        unsafe { _mm_prefetch::<_MM_HINT_T0>(std::ptr::from_ref(at).cast()) };
    }
    #[cfg(not(target_arch = "x86_64"))]
    let _ = at;
}

// Memory: one buffer outside the loop, cleared each round.
fn longest(lines: &[&str]) -> usize {
    let mut words: Vec<usize> = Vec::new();
    let mut most = 0;
    for line in lines {
        words.clear();
        words.extend(line.split_whitespace().map(str::len));
        most = most.max(words.len());
    }
    most
}

// Branches: the rare side marked cold; a table for value-to-value cases.
#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(u8)]
enum Unit {
    Milli,
    One,
    Kilo,
}
const FACTOR: [f32; 3] = [1e-3, 1.0, 1e3];
const _: () = assert!(FACTOR.len() == Unit::Kilo as usize + 1);

fn unit_of(suffix: u8) -> Option<Unit> {
    match suffix {
        b'm' => Some(Unit::Milli),
        b' ' => Some(Unit::One),
        b'k' => Some(Unit::Kilo),
        _ => {
            std::hint::cold_path();
            None
        }
    }
}

#[test]
fn other_forms() {
    let mut parts = Parts {
        x: vec![1.0],
        dx: vec![2.0],
        hp: vec![1000],
    };
    step(&mut parts, 0.5);
    assert_eq!((parts.x[0], parts.hp[0]), (2.0, 1000));
    assert_eq!(sum_flagged(&[0b101], &[3, 4, 5]), 8);
    let rows = [[0.0; 8], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.0, 1.0]];
    let mut prices = [0.0; 2];
    price_all(&[1, 0], &rows, &mut prices);
    assert_eq!(prices, [2.0, 0.0]);
    let table: Vec<f64> = (0..100).map(|i| f64::from(i / 3)).collect(); // with repeats
    let keys: Vec<f64> = (0..37).map(|i| f64::from(i) - 1.5).collect();
    for len in 0..=table.len() {
        let mut below = vec![0; keys.len()];
        locate_all(&table[..len], &keys, &mut below);
        for (key, &got) in keys.iter().zip(&below) {
            assert_eq!(
                got as usize,
                table[..len].iter().filter(|&entry| entry < key).count()
            );
        }
    }
    assert_eq!(Slot::default().0.into_inner(), 0);
    assert_eq!(longest(&["a b", "a b c", ""]), 3);
    assert_eq!(unit_of(b'k').map(|unit| FACTOR[unit as usize]), Some(1e3));
    assert_eq!(unit_of(b'x'), None);
}
```

## Spelling

| Form | Rust |
|---|---|
| Compile-time check | `const _: () = assert!(size_of::<Header>() == 16);` |
| Assertion | `assert!` for what a caller must guarantee; `debug_assert!` for a check too slow to ship. One condition each |
| Two loops for two kinds of work | a `const` generic, or an `if` around the loops |
| Value expression | `if c { a } else { b }`, `min`, `max`, `clamp`, `usize::from(c)` |
| Unpredictable condition | `std::hint::select_unpredictable(c, a, b)` |
| Bit operations | `count_ones`, `trailing_zeros`, `leading_zeros` |
| Search for one value | the `memchr` crate for bytes, `iter().position` on short slices |
| Removing an element | `swap_remove`, on every array that shares the index |
| Index type | a `#[repr(transparent)]` newtype over `u32` |
| Named error | an enum with one variant per cause; a unit struct when there is one cause |
| Built once at run time | build it in `main` and pass it down; `LazyLock` for a true process-wide value |
| Buffered output | `BufWriter`, then `flush()?` once |
| Reused arena | the `bumpalo` crate |
| Pool with generation counters | the `slotmap` crate |
| Fixed set of strings | the `phf` crate, built at compile time |
| Small list that rarely grows | the `smallvec` or `arrayvec` crate |
| Work split across threads | `std::thread::scope`, or `par_chunks_mut` from the `rayon` crate |
| Error types | `thiserror` in a library, `anyhow` only in a binary |

The borrow checker flags a badly placed variable. When a field needs `Rc`, `'static` or a `clone()` only to compile, pass the value as a parameter.

Match every variant of your own enums by name, with no `_` arm, so a new variant makes the compiler list each place to update.

## Docs

`# Errors` on a function returning `Result`, with the condition for each error. `# Panics` for every assertion a caller can trip. `# Safety` on an `unsafe fn`, and a `// SAFETY:` comment at each `unsafe` block saying why it holds. `expect("...")` states why the failure cannot happen.

## Build

- Name the CPU in `.cargo/config.toml`: `rustflags = ["-C", "target-cpu=x86-64-v3"]`. The default is the oldest x86-64.
- Release profile: `opt-level = 3`, `lto = "fat"`, `codegen-units = 1`.
- Gates: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, `cargo test --release`. A plain loop kept as a test's answer key can carry `#[expect(clippy::manual_clamp, reason = "answer key")]`.

To serve newer CPUs from one binary, compile the same body twice and choose at run time:

```rust
const BLOCK: usize = 16;
#[inline(always)]
fn sum_body(values: &[f32]) -> f64 {
    let (blocks, tail) = values.as_chunks::<BLOCK>();
    let mut totals = [0.0f64; BLOCK];
    for block in blocks {
        for (total, &value) in totals.iter_mut().zip(block) {
            *total += f64::from(value);
        }
    }
    totals.iter().sum::<f64>() + tail.iter().copied().map(f64::from).sum::<f64>()
}
#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2,fma")]
fn sum_v3(values: &[f32]) -> f64 {
    sum_body(values)
}
pub fn sum(values: &[f32]) -> f64 {
    #[cfg(target_arch = "x86_64")]
    if is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma") {
        // SAFETY: both features were just detected.
        return unsafe { sum_v3(values) };
    }
    sum_body(values)
}
```
