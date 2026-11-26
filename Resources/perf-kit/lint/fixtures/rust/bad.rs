// Every block below breaks one rule. `expect:` names the finding the linter
// must report on that line (or on the next line when it stands alone).
// This file is a lint fixture; it is never compiled.

use std::collections::{HashMap, LinkedList}; // expect: linked-list
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, mpsc};

// expect: function-too-long, missing-assertion
pub fn too_long(input: &[u32]) -> u32 {
    let mut total = 0;
    total += input[0];
    total += input[1];
    total += input[2];
    total += input[3];
    total += input[4];
    total += input[5];
    total += input[6];
    total += input[7];
    total += input[8];
    total += input[9];
    total += input[10];
    total += input[11];
    total += input[12];
    total += input[13];
    total += input[14];
    total += input[15];
    total += input[16];
    total += input[17];
    total += input[18];
    total += input[19];
    total += input[20];
    total += input[21];
    total += input[22];
    total += input[23];
    total += input[24];
    total += input[25];
    total += input[26];
    total += input[27];
    total += input[28];
    total += input[29];
    total += input[30];
    total += input[31];
    total += input[32];
    total += input[33];
    total += input[34];
    total += input[35];
    total += input[36];
    total += input[37];
    total += input[38];
    total += input[39];
    total += input[40];
    total += input[41];
    total += input[42];
    total += input[43];
    total += input[44];
    total += input[45];
    total += input[46];
    total += input[47];
    total += input[48];
    total += input[49];
    total += input[50];
    total += input[51];
    total += input[52];
    total += input[53];
    total += input[54];
    total += input[55];
    total += input[56];
    total += input[57];
    total += input[58];
    total += input[59];
    total += input[60];
    total += input[61];
    total += input[62];
    total += input[63];
    total += input[64];
    total += input[65];
    total += input[66];
    total += input[67];
    total += input[68];
    total += input[69];
    total += input[70];
    total
}

// expect: line-too-long
pub fn long_line(a: u32, b: u32) -> u32 { a.wrapping_mul(b).wrapping_add(a).wrapping_mul(b).wrapping_add(a).wrapping_mul(b) }

// expect: too-many-parameters
pub fn many(a: u32, b: u32, c: u32, d: u32, e: u32, f: u32, g: u32) -> u32 {
    a + b + c + d + e + f + g
}

// expect: bool-parameters
pub fn flags(data: &[u8], reverse: bool, strict: bool) -> usize {
    data.len() + usize::from(reverse) + usize::from(strict)
}

// expect: recursion
pub fn depth(node: usize, parents: &[usize]) -> usize {
    if node == 0 { 0 } else { 1 + depth(parents[node], parents) }
}

// expect: large-generic-function
pub fn generic_body<T: Copy + Into<u64>>(items: &[T]) -> u64 {
    assert!(!items.is_empty());
    let mut a = 0u64;
    a += items[0].into();
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    a ^= a << 19;
    a ^= a >> 20;
    a ^= a << 21;
    a ^= a >> 22;
    a ^= a << 23;
    a
}

#[inline(always)]
pub fn forced(x: u64) -> u64 { // expect: inline-always-large
    assert!(x != 0);
    let mut a = x;
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    a
}

pub trait Shape {
    fn area(&self) -> f32;
}

// tidy: hot
pub fn hot_dispatch(shapes: &[&dyn Shape]) -> f32 { // expect: dynamic-dispatch-in-hot-path
    let mut total = 0.0;
    for shape in shapes {
        total += shape.area(); // expect: float-reduction-single-chain
    }
    total
}

pub struct Scene {
    pub boxed: Vec<Box<u32>>,   // expect: boxed-elements
    pub rows: Vec<Vec<f32>>,    // expect: nested-growable
    pub hits: Vec<AtomicU64>,   // expect: atomic-array-unpadded
    pub queue: LinkedList<u32>, // expect: linked-list
}

// tidy: hot
pub fn hot_lookup(keys: &[u32], shared: &Arc<Vec<u32>>, lock: &Mutex<u32>) -> u32 { // expect: shared-ownership-in-hot-path, lock-in-hot-path
    let mut seen = HashMap::new(); // expect: siphash-in-hot-path, allocation-in-hot-path
    let mut total = 0;
    for &key in keys {
        if key > 10 { // expect: branch-in-hot-loop
            total += shared[0] / key; // expect: division-in-hot-loop
        }
        seen.insert(key, total);
    }
    total + *lock.lock().expect("poisoned")
}

pub fn count_bits(mut word: u64) -> u32 {
    let mut count = 0;
    while word != 0 {
        word &= word - 1; // expect: manual-bit-trick
        count += 1;
    }
    count
}

pub fn spawn_workers() {
    let (sender, receiver) = mpsc::channel::<u32>(); // expect: unbounded-queue
    drop((sender, receiver));
}

pub fn labels(count: usize) -> Vec<String> {
    let mut out = Vec::new(); // expect: missing-reserve
    for i in 0..count {
        out.push(format!("item {i}")); // expect: allocation-in-loop
    }
    out
}

pub fn report(values: &[u32]) {
    for value in values {
        println!("{value}"); // expect: print-in-loop
        std::io::stdout().flush().expect("flush"); // expect: flush-in-loop
        let _file = std::fs::File::open("/tmp/x"); // expect: io-call-in-loop
    }
}

// expect: unbuffered-file-write
pub fn save(path: &str, lines: &[String]) -> std::io::Result<()> {
    let mut file = std::fs::File::create(path)?;
    for line in lines {
        writeln!(file, "{line}")?;
    }
    Ok(())
}

pub fn checks(a: usize, b: usize, flag: &AtomicU64) {
    assert!(a > 0 && b > 0); // expect: compound-assertion
    let _ = std::fs::remove_file("/tmp/x"); // expect: swallowed-error
    flag.store(1, Ordering::SeqCst); // expect: seqcst-unjustified
}

pub fn spin(flag: &AtomicU64) {
    loop { // expect: unbounded-loop
        if flag.load(Ordering::Relaxed) == 1 {
            break;
        }
    }
}

// expect: simd-helper-not-inlined
fn kernel_helper<S: Simd>(chunk: &[f32]) -> Vector<S, f32> {
    Vector::<S, f32>::load(chunk)
}

#[with_simd]
pub fn sum<S: Simd>(values: &[f32]) -> f32 { // expect: simd-tail-unhandled
    let mut total = 0.0f32.splat::<S>();
    for chunk in values.chunks_exact(f32::lanes::<S>()) {
        total += Vector::<S, f32>::load(chunk);
    }
    total.reduce_add()
}

#[repr(C)]
pub struct Padded { // expect: struct-padding
    pub a: bool,
    pub b: u64,
    pub c: bool,
    pub d: u32,
}

pub struct Monster { // expect: bool-heavy-struct
    pub alive: bool,
    pub visible: bool,
    pub hostile: bool,
    pub health: u32,
}

pub fn silenced(a: usize, b: usize) {
    // expect: allow-without-reason
    // tidy: allow(compound-assertion)
    assert!(a > 0 && b > 0);
}
