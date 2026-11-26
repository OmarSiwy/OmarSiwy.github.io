// The same jobs as bad.rs, written so that no rule fires. Lint fixture.
// tidy: hot-file

use std::io::{BufWriter, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;

/// Plain data: the kind is a small integer, so one table replaces dispatch.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct ShapeData {
    pub width: f32,
    pub height: f32,
    pub kind: u32,
}

const _: () = assert!(size_of::<ShapeData>() == 12);

const AREA_FACTOR: [f32; 4] = [1.0, 1.0, 0.5, 3.141_592_7];

pub fn total_area(shapes: &[ShapeData]) -> f32 {
    let mut totals = [0.0f32; 4]; // four chains: the adds overlap in the pipeline
    let mut chunks = shapes.chunks_exact(4);
    for chunk in &mut chunks {
        for (total, shape) in totals.iter_mut().zip(chunk) {
            *total += AREA_FACTOR[shape.kind as usize] * shape.width * shape.height;
        }
    }
    let mut total = totals.iter().sum::<f32>();
    for shape in chunks.remainder() {
        total += AREA_FACTOR[shape.kind as usize] * shape.width * shape.height;
    }
    total
}

/// One cache line per counter, so two threads never write the same line.
#[repr(align(64))]
pub struct PaddedCounter(pub AtomicU64);

const _: () = assert!(size_of::<PaddedCounter>() == 64);

pub fn count_bits(word: u64) -> u32 {
    word.count_ones()
}

pub fn keep_small(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        out[kept] = value;
        kept += usize::from(value < limit);
    }
    kept
}

pub fn scaled(values: &[u32], divisor: u32, out: &mut [u32]) {
    assert!(divisor.is_power_of_two());
    assert!(out.len() == values.len());
    let shift = divisor.trailing_zeros();
    for (slot, &value) in out.iter_mut().zip(values) {
        *slot = value >> shift;
    }
}

pub fn first_failure(codes: &[u32]) -> Option<usize> {
    for (index, &code) in codes.iter().enumerate() {
        // Rare: failures are the exception, so this branch predicts well.
        if code != 0 {
            return Some(index);
        }
    }
    None
}

pub fn spawn_workers() -> (mpsc::SyncSender<u32>, mpsc::Receiver<u32>) {
    mpsc::sync_channel(1024)
}

pub fn wait_for(flag: &AtomicU64) {
    // Bounded: the writer sets the flag exactly once, during start-up.
    loop {
        // Predictable: false on every pass but the last.
        if flag.load(Ordering::Acquire) == 1 {
            break;
        }
        std::hint::spin_loop();
    }
}

pub fn publish(flag: &AtomicU64) {
    // SeqCst: this store must be ordered against the reader's own store (Dekker).
    flag.store(1, Ordering::SeqCst);
}

pub fn checks(a: usize, b: usize) {
    assert!(a > 0);
    assert!(b > 0);
    // tidy: allow(compound-assertion) the pair is one invariant and is reported as one
    assert!(a < 10 && b < 10);
}
