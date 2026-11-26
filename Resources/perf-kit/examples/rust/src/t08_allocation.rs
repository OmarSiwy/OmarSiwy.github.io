//! Topic 8: allocation. Group objects by lifetime, and hand out handles
//! instead of pointers.

use bumpalo::{Bump, collections::Vec as BumpVec};

// snip:arena
/// Counts the distinct words of one request, ignoring case. Every temporary
/// dies with the request, so every temporary goes into `scratch`.
pub fn distinct_words(request: &str, scratch: &Bump) -> usize {
    let mut words = BumpVec::new_in(scratch);
    for word in request.split_ascii_whitespace() {
        let lowered = scratch.alloc_str(word); // copy into the arena
        lowered.make_ascii_lowercase();
        words.push(&*lowered);
    }
    words.sort_unstable();
    words.dedup();
    words.len()
}

#[must_use]
pub fn serve(requests: &[&str]) -> usize {
    let mut scratch = Bump::with_capacity(64 * 1024);
    let mut total = 0;
    for request in requests {
        total += distinct_words(request, &scratch);
        scratch.reset(); // one pointer move frees every temporary at once
    }
    total
}
// endsnip

/// The same job with one heap allocation per word.
pub fn distinct_words_heap(request: &str) -> usize {
    let mut words: Vec<String> = request
        .split_ascii_whitespace()
        .map(str::to_ascii_lowercase)
        .collect();
    words.sort_unstable();
    words.dedup();
    words.len()
}

// snip:handles
/// An index plus a generation. Copyable, 8 bytes, and checkable.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Handle {
    index: u32,
    generation: u32,
}

struct Slot<T> {
    generation: u32,
    value: Option<T>,
}

/// The pool owns the memory. The outside world only ever holds handles.
#[derive(Default)]
pub struct Pool<T> {
    slots: Vec<Slot<T>>,
    free: Vec<u32>,
}

impl<T> Pool<T> {
    pub fn insert(&mut self, value: T) -> Handle {
        if let Some(index) = self.free.pop() {
            let slot = &mut self.slots[index as usize];
            slot.value = Some(value);
            return Handle {
                index,
                generation: slot.generation,
            };
        }
        assert!(self.free.is_empty());
        let index = u32::try_from(self.slots.len()).expect("fewer than 2^32 slots");
        self.slots.push(Slot {
            generation: 0,
            value: Some(value),
        });
        Handle {
            index,
            generation: 0,
        }
    }

    /// A stale handle yields `None`. It can never reach a newer object.
    #[must_use]
    pub fn get(&self, handle: Handle) -> Option<&T> {
        let slot = self.slots.get(handle.index as usize)?;
        if slot.generation != handle.generation {
            return None;
        }
        slot.value.as_ref()
    }

    pub fn remove(&mut self, handle: Handle) -> Option<T> {
        let slot = self.slots.get_mut(handle.index as usize)?;
        if slot.generation != handle.generation {
            return None;
        }
        let value = slot.value.take()?;
        slot.generation += 1; // every outstanding handle to this slot is now stale
        self.free.push(handle.index);
        Some(value)
    }
}
// endsnip

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arena_and_heap_agree() {
        let requests = ["the quick brown The fox", "", "a A a b B c", "one"];
        let expected: usize = requests.iter().map(|r| distinct_words_heap(r)).sum();
        assert_eq!(serve(&requests), expected);
        assert_eq!(expected, 4 + 3 + 1);
    }

    #[test]
    fn stale_handles_are_rejected() {
        let mut pool = Pool {
            slots: Vec::new(),
            free: Vec::new(),
        };
        let a = pool.insert("a");
        let b = pool.insert("b");
        assert_eq!(pool.remove(a), Some("a"));
        let c = pool.insert("c"); // reuses a's slot
        assert_eq!(pool.get(a), None);
        assert_eq!(pool.remove(a), None);
        assert_eq!(pool.get(b), Some(&"b"));
        assert_eq!(pool.get(c), Some(&"c"));
        assert_eq!(c.index, a.index);
        assert_ne!(c.generation, a.generation);
    }
}
