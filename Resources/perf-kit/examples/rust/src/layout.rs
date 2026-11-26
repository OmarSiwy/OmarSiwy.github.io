//! Compile-time layout checks. A struct's size is part of its interface on a
//! hot path; these macros make a change to it a compile error.
//!
//! Copy this file into the crate as `src/layout.rs` and add `mod layout;`.
//!
//! ```ignore
//! assert_size!(Particle, 64);
//! assert_no_padding!(Header { id: u64, length: u32, kind: u16, flags: u16 });
//! assert_cache_aligned!(PaddedCounter);
//! ```

/// Fails to compile when `$type` is not exactly `$bytes` bytes.
#[macro_export]
macro_rules! assert_size {
    ($type:ty, $bytes:expr) => {
        const _: () = assert!(
            ::core::mem::size_of::<$type>() == $bytes,
            concat!(
                stringify!($type),
                " changed size: update the assertion on purpose"
            )
        );
    };
}

/// Fails to compile when the listed fields do not account for every byte of
/// the struct. List all of them: a forgotten field reads as padding.
#[macro_export]
macro_rules! assert_no_padding {
    ($type:ty { $($field:ident : $field_type:ty),+ $(,)? }) => {
        const _: () = assert!(
            ::core::mem::size_of::<$type>() == 0 $(+ ::core::mem::size_of::<$field_type>())+,
            concat!(stringify!($type), " has padding: reorder its fields by decreasing alignment")
        );
        // Naming each field keeps the list honest when a field is renamed or removed.
        const _: fn(&$type) = |value| {
            $(let _: &$field_type = &value.$field;)+
        };
    };
}

/// Fails to compile unless `$type` owns whole cache lines, so two values can
/// never share one (`#[repr(align(64))]`).
#[macro_export]
macro_rules! assert_cache_aligned {
    ($type:ty) => {
        const _: () = assert!(
            ::core::mem::align_of::<$type>() >= 64,
            concat!(
                stringify!($type),
                " must start on a cache line: add #[repr(align(64))]"
            )
        );
        const _: () = assert!(
            ::core::mem::size_of::<$type>() % 64 == 0,
            concat!(stringify!($type), " must end on a cache line")
        );
    };
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::AtomicU64;

    #[repr(C)]
    struct Header {
        id: u64,
        length: u32,
        kind: u16,
        flags: u16,
    }
    assert_size!(Header, 16);
    assert_no_padding!(Header {
        id: u64,
        length: u32,
        kind: u16,
        flags: u16
    });

    #[repr(align(64))]
    struct Counter(#[allow(dead_code, reason = "only the layout is under test")] AtomicU64);
    assert_cache_aligned!(Counter);

    #[test]
    fn layout_macros_accept_a_dense_struct() {
        let header = Header {
            id: 1,
            length: 2,
            kind: 3,
            flags: 4,
        };
        assert_eq!(header.id + u64::from(header.length), 3);
        assert_eq!(header.kind + header.flags, 7);
    }
}
