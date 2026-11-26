//! Topic 9: hardware-aware algorithms. A binary search that counts cache
//! misses instead of comparisons.

// snip:eytzinger
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
pub struct Eytzinger {
    slots: Vec<u32>,
}

impl Eytzinger {
    #[must_use]
    pub fn new(sorted: &[u32]) -> Self {
        assert!(sorted.is_sorted());
        let mut slots = vec![0; sorted.len() + 1];
        let mut next = 0;
        fill(&mut slots, sorted, &mut next, 1);
        assert_eq!(next, sorted.len());
        Self { slots }
    }

    /// The smallest stored value that is `>= target`.
    // tidy: hot
    #[must_use]
    pub fn lower_bound(&self, target: u32) -> Option<u32> {
        let slots = &self.slots[..];
        let mut k = 1;
        while k < slots.len() {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            prefetch(slots, 16 * k);
            k = 2 * k + usize::from(slots[k] < target); // no branch to mispredict
        }
        k >>= k.trailing_ones() + 1; // undo the final run of right turns
        (k != 0).then(|| slots[k])
    }
}

/// In-order walk of the implicit tree.
// tidy: allow-fn(recursion) depth is log2(n): at most 33 frames for a 32-bit count
fn fill(slots: &mut [u32], sorted: &[u32], next: &mut usize, k: usize) {
    if k < slots.len() {
        fill(slots, sorted, next, 2 * k);
        slots[k] = sorted[*next];
        *next += 1;
        fill(slots, sorted, next, 2 * k + 1);
    }
}

#[inline(always)]
fn prefetch(slots: &[u32], index: usize) {
    #[cfg(target_arch = "x86_64")]
    {
        use core::arch::x86_64::{_MM_HINT_T0, _mm_prefetch};
        // SAFETY: a prefetch never faults, and wrapping_add keeps the pointer
        // arithmetic defined even when the index is past the end.
        unsafe { _mm_prefetch::<_MM_HINT_T0>(slots.as_ptr().wrapping_add(index).cast()) };
    }
    #[cfg(not(target_arch = "x86_64"))]
    let _ = (slots, index);
}
// endsnip

/// Baseline: the standard library's binary search on the sorted array.
#[must_use]
pub fn lower_bound_sorted(sorted: &[u32], target: u32) -> Option<u32> {
    sorted.get(sorted.partition_point(|&v| v < target)).copied()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Rng;

    #[test]
    fn matches_binary_search() {
        let mut rng = Rng(21);
        for len in [0usize, 1, 2, 3, 15, 16, 17, 100, 1000] {
            let mut sorted: Vec<u32> = (0..len).map(|_| rng.below(5000)).collect();
            sorted.sort_unstable();
            let tree = Eytzinger::new(&sorted);
            for target in (0..5200).step_by(7) {
                assert_eq!(
                    tree.lower_bound(target),
                    lower_bound_sorted(&sorted, target),
                    "len {len} target {target}"
                );
            }
        }
    }
}
