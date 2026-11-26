//! Topic 13: correctness tooling. Every fast version keeps its slow twin,
//! and a test hammers the two against each other.

const std = @import("std");
const assert = std.debug.assert;
const Rng = @import("root.zig").Rng;
const branchless = @import("t04_branchless.zig");

// snip:asserts
/// Assertions state the contract on the way in and check the result on the
/// way out. In Debug and ReleaseSafe builds a failed assertion is a crash at
/// the line that caused it, instead of silent corruption later.
pub fn filterBelowChecked(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    const kept = branchless.filterBelow(values, limit, out);
    assert(kept <= values.len);
    for (out[0..kept]) |value| assert(value < limit);
    return kept;
}
// endsnip

// snip:differential
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug.
pub fn checkFilter(gpa: std.mem.Allocator, bytes: []const u8) !void {
    if (bytes.len == 0) return;
    const limit: u32 = bytes[0];
    const count = bytes.len - 1;
    const buffers = try gpa.alloc(u32, 3 * count);
    defer gpa.free(buffers);
    const values = buffers[0..count];
    const fast = buffers[count .. 2 * count];
    const slow = buffers[2 * count ..];
    for (values, bytes[1..]) |*value, byte| value.* = byte;
    const kept_fast = filterBelowChecked(values, limit, fast);
    const kept_slow = branchless.filterBelowBranchy(values, limit, slow);
    try std.testing.expectEqualSlices(u32, slow[0..kept_slow], fast[0..kept_fast]);
}

// `zig build test --fuzz` keeps generating inputs for this test.
test "fuzz: branchless filter matches the branchy one" {
    try std.testing.fuzz({}, fuzzFilter, .{});
}

fn fuzzFilter(_: void, smith: *std.testing.Smith) !void {
    var bytes: [256]u8 = undefined;
    const len = smith.valueRangeAtMost(u16, 0, bytes.len);
    smith.bytes(bytes[0..len]);
    try checkFilter(std.testing.allocator, bytes[0..len]);
}
// endsnip

test "differential on random inputs" {
    var rng: Rng = .{ .state = 13 };
    var bytes: [300]u8 = undefined;
    for (0..2000) |_| {
        const len = rng.below(bytes.len);
        for (bytes[0..len]) |*byte| byte.* = @intCast(rng.below(256));
        try checkFilter(std.testing.allocator, bytes[0..len]);
    }
}
