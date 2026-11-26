//! Topic 5: SIMD with Zig's vector types. The width is chosen at compile
//! time for the CPU the build targets.

const std = @import("std");
const Rng = @import("root.zig").Rng;

// snip:scalar
/// Reference version: the sum of every value below `limit`.
pub fn sumBelowScalar(values: []const f32, limit: f32) f32 {
    var sum: f32 = 0;
    for (values) |value| {
        if (value < limit) sum += value;
    }
    return sum;
}
// endsnip

// snip:scalar_select
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
pub fn sumBelowSelect(values: []const f32, limit: f32) f32 {
    var sum: f32 = 0;
    for (values) |value| sum += if (value < limit) value else 0;
    return sum;
}
// endsnip

// snip:simd
/// 4 lanes with SSE, 8 with AVX2, 16 with AVX-512: whatever the target has.
pub const lanes = std.simd.suggestVectorLength(f32) orelse 4;
pub const Vec = @Vector(lanes, f32);

pub fn sumBelow(values: []const f32, limit: f32) f32 {
    const limit_v: Vec = @splat(limit);
    const zero: Vec = @splat(0);
    var sum = zero;

    var i: usize = 0;
    while (i + lanes <= values.len) : (i += lanes) {
        const v: Vec = values[i..][0..lanes].*;
        // The comparison gives a vector of bools; select keeps v or 0 per lane.
        sum += @select(f32, v < limit_v, v, zero);
    }

    var total = @reduce(.Add, sum); // one horizontal sum, outside the loop
    for (values[i..]) |value| { // tail: fewer than `lanes` left
        if (value < limit) total += value;
    }
    return total;
}
// endsnip

// snip:find
/// Many comparisons, one branch: test a whole vector, branch only on a hit.
pub fn find(haystack: []const u32, needle: u32) ?usize {
    const width = std.simd.suggestVectorLength(u32) orelse 4;
    const needle_v: @Vector(width, u32) = @splat(needle);
    var i: usize = 0;
    while (i + width <= haystack.len) : (i += width) {
        const v: @Vector(width, u32) = haystack[i..][0..width].*;
        if (std.simd.firstTrue(v == needle_v)) |lane| return i + lane;
    }
    return if (std.mem.indexOfScalar(u32, haystack[i..], needle)) |offset| i + offset else null;
}
// endsnip

test "simd matches scalar on every tail length" {
    var rng: Rng = .{ .state = 5 };
    var values: [200]f32 = undefined;
    for (0..values.len) |len| {
        // Small integers: every partial sum is exact, so order cannot matter.
        for (values[0..len]) |*value| value.* = @floatFromInt(rng.below(100));
        const expected = sumBelowScalar(values[0..len], 50);
        try std.testing.expectEqual(expected, sumBelow(values[0..len], 50));
        try std.testing.expectEqual(expected, sumBelowSelect(values[0..len], 50));
    }
}

test "find matches a linear scan" {
    var rng: Rng = .{ .state = 11 };
    var haystack: [130]u32 = undefined;
    for (0..haystack.len) |len| {
        for (haystack[0..len]) |*value| value.* = rng.below(50);
        for ([_]u32{ 0, 7, 49, 99 }) |needle| {
            const expected = std.mem.indexOfScalar(u32, haystack[0..len], needle);
            try std.testing.expectEqual(expected, find(haystack[0..len], needle));
        }
    }
}
