//! Topic 10: working with the compiler. Give the optimizer the facts it
//! cannot prove.

const std = @import("std");
const assert = std.debug.assert;

pub const Stats = struct {
    total: u64 = 0,

    // snip:member
    /// `stats` and `values` are both plain pointers, and nothing says they
    /// point to different memory. For all the compiler knows, `values` could
    /// contain `stats.total`, so it must be ready to store it every iteration.
    // tidy: allow-fn(member-accumulator) the "before" half of the example
    pub fn addAllField(stats: *Stats, values: []const u64) void {
        for (values) |value| stats.total += value;
    }
    // endsnip

    // snip:local_accumulator
    /// A local cannot alias anything. It stays in a register, the loop
    /// vectorizes, and the field is written once.
    // tidy: hot
    pub fn addAll(stats: *Stats, values: []const u64) void {
        var total = stats.total;
        for (values) |value| total += value;
        stats.total = total;
    }
    // endsnip
};

// snip:explicit_vectors
/// For Zig 0.16 and 0.17, whose builds leave the loop vectorizer off: the
/// same sum with the SIMD and the four accumulators written out.
pub fn addAllVectors(stats: *Stats, values: []const u64) void {
    const lanes = comptime std.simd.suggestVectorLength(u64) orelse 2;
    const Vec = @Vector(lanes, u64);
    var sums: [4]Vec = @splat(@splat(0));
    var i: usize = 0;
    while (i + 4 * lanes <= values.len) : (i += 4 * lanes) {
        inline for (&sums, 0..) |*sum, chain| sum.* +%= values[i + chain * lanes ..][0..lanes].*;
    }
    var total = stats.total +% @reduce(.Add, (sums[0] +% sums[1]) +% (sums[2] +% sums[3]));
    for (values[i..]) |value| total +%= value;
    stats.total = total;
}
// endsnip

// snip:aliased
/// Three slices, and nothing says they do not overlap.
pub fn scaleAddAliased(dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = x * k + y;
}
// endsnip

// snip:proved
/// `noalias` is the promise: nothing else in this call reaches `dst`'s memory.
// tidy: hot
pub fn scaleAdd(noalias dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = x * k + y;
}
// endsnip

// snip:fused
/// `@mulAdd` asks for one fused multiply-add instruction. C and C++ compilers
/// fuse `x * k + y` on their own; Zig and Rust only do it when asked.
pub fn scaleAddFused(noalias dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = @mulAdd(f32, x, k, y);
}
// endsnip

// snip:helpers
/// Unsigned division by a constant is one shift or one multiply. The signed
/// version needs extra instructions to round toward zero.
pub fn bucket(offset: u32) u32 {
    return offset / 4096;
}

/// The slow path is marked cold, so the hot path stays small and falls through.
pub fn checkedGet(values: []const u32, index: usize) u32 {
    if (index >= values.len) {
        @branchHint(.cold);
        std.debug.panic("index {d} out of range for length {d}", .{ index, values.len });
    }
    return values[index];
}

/// Floating-point addition is not associative, so the compiler may not
/// reorder a sum. This scope gives it permission; the last bits may change.
pub fn sumReassociated(values: []const f32) f32 {
    @setFloatMode(.optimized); // acceptable: callers tolerate a different rounding
    var sum: f32 = 0;
    for (values) |value| sum += value;
    return sum;
}
// endsnip

test "both versions agree" {
    var a: [103]f32 = undefined;
    var b: [103]f32 = undefined;
    for (&a, &b, 0..) |*x, *y, i| {
        x.* = @floatFromInt(i);
        y.* = @floatFromInt(2 * i);
    }
    var x: [103]f32 = undefined;
    var y: [103]f32 = undefined;
    scaleAddAliased(&x, &a, &b, 3.0);
    scaleAdd(&y, &a, &b, 3.0);
    try std.testing.expectEqualSlices(f32, &x, &y);
    scaleAddFused(&y, &a, &b, 3.0);
    try std.testing.expectEqualSlices(f32, &x, &y);
    try std.testing.expectEqual(@as(f32, 10.0 * 3.0 + 20.0), x[10]);
}

test "helpers" {
    var stats: Stats = .{ .total = 1 };
    stats.addAll(&.{ 1, 2, 3 });
    try std.testing.expectEqual(@as(u64, 7), stats.total);
    stats.addAllField(&.{ 1, 2, 3 });
    try std.testing.expectEqual(@as(u64, 13), stats.total);
    const many: [37]u64 = @splat(2);
    addAllVectors(&stats, &many);
    try std.testing.expectEqual(@as(u64, 13 + 74), stats.total);
    try std.testing.expectEqual(@as(u32, 1), bucket(8191));
    try std.testing.expectEqual(@as(u32, 5), checkedGet(&.{ 4, 5 }, 1));
    try std.testing.expectEqual(@as(f32, 6.0), sumReassociated(&.{ 1.0, 2.0, 3.0 }));
}
