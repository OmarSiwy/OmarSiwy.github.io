//! Topic 6: parallelism. First inside one core, then across cores.

const std = @import("std");
const assert = std.debug.assert;
const Allocator = std.mem.Allocator;
const Rng = @import("root.zig").Rng;
const simd = @import("t05_simd.zig");
const lanes = simd.lanes;
const Vec = simd.Vec;

// snip:ilp
/// Four accumulators: four additions in flight at once instead of one.
// tidy: hot
pub fn sumBelowX4(values: []const f32, limit: f32) f32 {
    const limit_v: Vec = @splat(limit);
    const zero: Vec = @splat(0);
    var sums: [4]Vec = @splat(zero); // independent dependency chains

    var i: usize = 0;
    while (i + 4 * lanes <= values.len) : (i += 4 * lanes) {
        inline for (&sums, 0..) |*sum, chain| {
            const v: Vec = values[i + chain * lanes ..][0..lanes].*;
            sum.* += @select(f32, v < limit_v, v, zero);
        }
    }

    const total = (sums[0] + sums[1]) + (sums[2] + sums[3]);
    return @reduce(.Add, total) + simd.sumBelow(values[i..], limit);
}
// endsnip

// snip:threads
const block = 1 << 16; // 256 KiB of f32: stays in a core's own cache

/// Workers claim blocks through one shared atomic cursor and keep their
/// running total private. Nothing is written to shared memory in the loop.
pub fn sumBelowParallel(
    gpa: Allocator,
    values: []const f32,
    limit: f32,
    thread_count: usize,
) !f32 {
    assert(thread_count > 0);
    var cursor: std.atomic.Value(usize) = .init(0);
    const totals = try gpa.alloc(f32, thread_count);
    defer gpa.free(totals);
    const threads = try gpa.alloc(std.Thread, thread_count);
    defer gpa.free(threads);
    {
        var spawned: usize = 0;
        defer for (threads[0..spawned]) |thread| thread.join();
        for (threads, totals) |*thread, *total| {
            thread.* = try std.Thread.spawn(.{}, worker, .{ values, limit, &cursor, total });
            spawned += 1;
        }
    }
    var sum: f32 = 0;
    for (totals) |total| sum += total;
    return sum;
}

fn worker(values: []const f32, limit: f32, cursor: *std.atomic.Value(usize), total: *f32) void {
    var local: f32 = 0;
    while (true) { // bounded: ends when the cursor passes the end of `values`
        const start = cursor.fetchAdd(block, .monotonic);
        if (start >= values.len) break;
        const end = @min(values.len, start + block);
        local += sumBelowX4(values[start..end], limit);
    }
    total.* = local; // one write per thread, after the loop
}
// endsnip

// snip:padded
/// When threads must write shared slots, give each slot its own cache line.
pub const PaddedCounter = struct {
    value: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0),
};
// endsnip

pub const BareCounter = struct {
    value: std.atomic.Value(u64) = .init(0),
};

/// Each thread bumps its own slot. `Slot` decides whether the slots share a line.
pub fn countInSlots(
    comptime Slot: type,
    gpa: Allocator,
    thread_count: usize,
    iterations: u64,
) !u64 {
    assert(thread_count > 0);
    const slots = try gpa.alloc(Slot, thread_count);
    defer gpa.free(slots);
    for (slots) |*slot| slot.* = .{};
    const threads = try gpa.alloc(std.Thread, thread_count);
    defer gpa.free(threads);
    {
        var spawned: usize = 0;
        defer for (threads[0..spawned]) |thread| thread.join();
        for (threads, slots) |*thread, *slot| {
            thread.* = try std.Thread.spawn(.{}, bump, .{ &slot.value, iterations });
            spawned += 1;
        }
    }
    var total: u64 = 0;
    for (slots) |*slot| total += slot.value.load(.monotonic);
    assert(total == thread_count * iterations);
    return total;
}

fn bump(counter: *std.atomic.Value(u64), iterations: u64) void {
    for (0..iterations) |_| _ = counter.fetchAdd(1, .monotonic);
}

test "all versions agree" {
    const gpa = std.testing.allocator;
    var rng: Rng = .{ .state = 8 };
    for ([_]usize{ 0, 1, 63, 64, 65, 1000, 200_000 }) |len| {
        // Small integers keep every partial sum exact in f32 (total < 2^24).
        const values = try gpa.alloc(f32, len);
        defer gpa.free(values);
        for (values) |*value| value.* = @floatFromInt(rng.below(100));
        const expected = simd.sumBelowScalar(values, 50);
        try std.testing.expectEqual(expected, sumBelowX4(values, 50));
        try std.testing.expectEqual(expected, try sumBelowParallel(gpa, values, 50, 3));
    }
}

test "counters count" {
    const gpa = std.testing.allocator;
    try std.testing.expectEqual(@as(u64, 20_000), try countInSlots(PaddedCounter, gpa, 2, 10_000));
    try std.testing.expectEqual(@as(u64, 20_000), try countInSlots(BareCounter, gpa, 2, 10_000));
    try std.testing.expect(@alignOf(PaddedCounter) >= 64);
}
