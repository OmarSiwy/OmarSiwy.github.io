//! Topic 10: working with the compiler. Give the optimizer the facts it
//! cannot prove.

// snip:indexed
/// Each `a[i]` and `b[i]` may panic, and a loop that can exit early cannot
/// be turned into straight vector code.
pub fn scale_add_indexed(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    for i in 0..dst.len() {
        dst[i] = a[i] * k + b[i];
    }
}
// endsnip

// snip:proved
/// Prove the lengths once, outside the loop. The body can no longer panic.
/// (`&mut` already tells the compiler that `dst` overlaps nothing.)
// tidy: hot
pub fn scale_add(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    assert!(a.len() == dst.len());
    assert!(b.len() == dst.len());
    for ((d, &x), &y) in dst.iter_mut().zip(a).zip(b) {
        *d = x * k + y;
    }
}
// endsnip

// snip:fused
/// `mul_add` asks for one fused multiply-add instruction. C and C++ compilers
/// fuse `x * k + y` on their own; Rust only does it when asked. Without FMA
/// hardware this becomes a slow library call, so use it in code built for
/// a target that has it.
pub fn scale_add_fused(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    assert!(a.len() == dst.len());
    assert!(b.len() == dst.len());
    for ((d, &x), &y) in dst.iter_mut().zip(a).zip(b) {
        *d = x.mul_add(k, y);
    }
}
// endsnip

pub struct Stats {
    pub total: u64,
}

// snip:member
impl Stats {
    /// In C++ this loop stores `total` to memory on every iteration, because
    /// `values` might contain it. Here `&mut self` proves that it cannot, so
    /// the compiler keeps the sum in a register and vectorizes the loop.
    pub fn add_all_field(&mut self, values: &[u64]) {
        for &value in values {
            self.total += value;
        }
    }
}
// endsnip

// snip:local_accumulator
impl Stats {
    /// The explicit form. It compiles to the same loop.
    // tidy: hot
    pub fn add_all(&mut self, values: &[u64]) {
        let mut total = self.total;
        for &value in values {
            total += value;
        }
        self.total = total;
    }
}
// endsnip

// snip:helpers
/// Unsigned division by a constant is one multiply and one shift. The signed
/// version needs extra instructions to round toward zero.
#[must_use]
pub const fn bucket(offset: u32) -> u32 {
    offset / 4096
}

/// The slow path is out of line and marked cold, so the hot path stays small.
#[must_use]
pub fn checked_get(values: &[u32], index: usize) -> u32 {
    match values.get(index) {
        Some(&value) => value,
        None => out_of_range(index, values.len()),
    }
}

#[cold]
#[inline(never)]
fn out_of_range(index: usize, len: usize) -> ! {
    panic!("index {index} out of range for length {len}")
}
// endsnip

#[cfg(test)]
#[allow(clippy::float_cmp, reason = "the variants must agree bit for bit")]
mod tests {
    use super::*;

    #[test]
    fn both_versions_agree() {
        let a: Vec<f32> = (0..103).map(|i| i as f32).collect();
        let b: Vec<f32> = (0..103).map(|i| (i * 2) as f32).collect();
        let mut x = vec![0.0; 103];
        let mut y = vec![0.0; 103];
        scale_add_indexed(&mut x, &a, &b, 3.0);
        scale_add(&mut y, &a, &b, 3.0);
        assert_eq!(x, y);
        scale_add_fused(&mut y, &a, &b, 3.0);
        assert_eq!(x, y);
        assert_eq!(x[10], 10.0 * 3.0 + 20.0);
    }

    #[test]
    fn helpers() {
        let mut stats = Stats { total: 1 };
        stats.add_all(&[1, 2, 3]);
        assert_eq!(stats.total, 7);
        stats.add_all_field(&[1, 2, 3]);
        assert_eq!(stats.total, 13);
        assert_eq!(bucket(8191), 1);
        assert_eq!(checked_get(&[4, 5], 1), 5);
    }

    #[test]
    #[should_panic(expected = "out of range")]
    fn checked_get_panics_out_of_line() {
        std::hint::black_box(checked_get(&[4, 5], 2));
    }
}
