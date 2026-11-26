//! Topic 4: branchless programming. Turn an unpredictable branch into arithmetic.

const std = @import("std");
const assert = std.debug.assert;
const Rng = @import("root.zig").Rng;

// snip:branchy
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
pub fn filterBelowBranchy(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        if (value < limit) {
            out[kept] = value;
            kept += 1;
        }
    }
    return kept;
}
// endsnip

// snip:branchless
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
// tidy: hot
pub fn filterBelow(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    return kept;
}
// endsnip

// snip:noalias
/// `out` is promised not to overlap `values`, so a store to it cannot change
/// a value that has not been read yet. The compiler is then free to read ahead.
pub fn filterBelowNoalias(values: []const u32, limit: u32, noalias out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    return kept;
}
// endsnip

// snip:toolbox
/// `low <= x and x < high` with one comparison: values below `low` wrap around.
pub fn inRange(x: u32, low: u32, high: u32) bool {
    return x -% low < high - low;
}

/// A table lookup instead of a chain of comparisons. Built at compile time.
const hex_digit_table: [256]bool = table: {
    var table: [256]bool = @splat(false);
    for (&table, 0..) |*entry, byte| entry.* = std.ascii.isHex(byte);
    break :table table;
};

pub fn isHexDigit(byte: u8) bool {
    return hex_digit_table[byte];
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
pub fn pick(condition: bool, a: u64, b: u64) u64 {
    if (condition) {
        @branchHint(.unpredictable);
        return a;
    }
    return b;
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
pub fn roundUpToPowerOfTwo(x: u32) u32 {
    return std.math.ceilPowerOfTwoAssert(u32, x);
}
// endsnip

test "branchless matches branchy" {
    const gpa = std.testing.allocator;
    var rng: Rng = .{ .state = 3 };
    for ([_]usize{ 0, 1, 2, 7, 64, 1000 }) |len| {
        const values = try gpa.alloc(u32, len);
        defer gpa.free(values);
        for (values) |*value| value.* = rng.below(100);
        const a = try gpa.alloc(u32, len);
        defer gpa.free(a);
        const b = try gpa.alloc(u32, len);
        defer gpa.free(b);
        const kept_a = filterBelowBranchy(values, 50, a);
        const kept_b = filterBelow(values, 50, b);
        try std.testing.expectEqualSlices(u32, a[0..kept_a], b[0..kept_b]);
        const kept_c = filterBelowNoalias(values, 50, b);
        try std.testing.expectEqualSlices(u32, a[0..kept_a], b[0..kept_c]);
    }
}

test "toolbox" {
    try std.testing.expect(inRange(5, 5, 10) and inRange(9, 5, 10));
    try std.testing.expect(!inRange(4, 5, 10) and !inRange(10, 5, 10));
    try std.testing.expect(isHexDigit('f') and isHexDigit('0') and !isHexDigit('g'));
    try std.testing.expectEqual(@as(u64, 1), pick(true, 1, 2));
    try std.testing.expectEqual(@as(u64, 2), pick(false, 1, 2));
    try std.testing.expectEqual(@as(u32, 32), roundUpToPowerOfTwo(17));
}
