//! Compile-time layout checks. A struct's size is part of its interface on a
//! hot path; these make a change to it a compile error.
//!
//! Copy this file into the project and call the checks from a `comptime` block:
//!
//!     comptime {
//!         layout.assertSize(Particle, 64);
//!         layout.assertNoPadding(Header);
//!         layout.assertCacheAligned(PaddedCounter);
//!     }

const std = @import("std");

/// Fails to compile when `T` is not exactly `bytes` bytes.
pub fn assertSize(comptime T: type, comptime bytes: usize) void {
    if (@sizeOf(T) != bytes) {
        @compileError(std.fmt.comptimePrint(
            "{s} is {d} bytes, expected {d}: update the assertion on purpose",
            .{ @typeName(T), @sizeOf(T), bytes },
        ));
    }
}

/// Fails to compile when the fields of `T` do not account for every byte of
/// it. The message says how many bytes are padding.
pub fn assertNoPadding(comptime T: type) void {
    var used: usize = 0;
    for (@typeInfo(T).@"struct".field_types) |Field| used += @sizeOf(Field);
    if (used != @sizeOf(T)) {
        @compileError(std.fmt.comptimePrint(
            "{s} has {d} padding bytes: order its fields by decreasing alignment",
            .{ @typeName(T), @sizeOf(T) - used },
        ));
    }
}

/// Fails to compile unless `T` owns whole cache lines, so two values can
/// never share one.
pub fn assertCacheAligned(comptime T: type) void {
    if (@alignOf(T) < std.atomic.cache_line) {
        @compileError(@typeName(T) ++ " must start on a cache line: align a field to " ++
            "std.atomic.cache_line");
    }
    if (@sizeOf(T) % std.atomic.cache_line != 0) {
        @compileError(@typeName(T) ++ " must end on a cache line");
    }
}

const Header = extern struct {
    id: u64,
    length: u32,
    kind: u16,
    flags: u16,
};

const Counter = struct {
    value: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0),
};

comptime {
    assertSize(Header, 16);
    assertNoPadding(Header);
    assertCacheAligned(Counter);
}

test "layout checks accept a dense struct" {
    const header: Header = .{ .id = 1, .length = 2, .kind = 3, .flags = 4 };
    try std.testing.expectEqual(@as(u64, 3), header.id + header.length);
    try std.testing.expectEqual(@as(u16, 7), header.kind + header.flags);
}
