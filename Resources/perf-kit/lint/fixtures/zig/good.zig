// The same jobs as bad.zig, written so that no rule fires. Lint fixture.
// tidy: hot-file

const std = @import("std");
const assert = std.debug.assert;

/// Plain data: the kind is a small integer, so one table replaces dispatch.
pub const ShapeData = extern struct {
    width: f32,
    height: f32,
    kind: u32,
};

comptime {
    assert(@sizeOf(ShapeData) == 12);
}

const area_factor = [4]f32{ 1.0, 1.0, 0.5, std.math.pi };

const lanes = std.simd.suggestVectorLength(f32) orelse 4;

pub fn totalArea(shapes: []const ShapeData) f32 {
    var totals: @Vector(lanes, f32) = @splat(0); // several chains: the adds overlap
    var i: usize = 0;
    while (i + lanes <= shapes.len) : (i += lanes) {
        var areas: [lanes]f32 = undefined;
        for (&areas, shapes[i..][0..lanes]) |*area, s| {
            area.* = area_factor[s.kind] * s.width * s.height;
        }
        totals += areas;
    }
    var tail: [lanes]f32 = @splat(0);
    for (tail[0 .. shapes.len - i], shapes[i..]) |*area, s| {
        area.* = area_factor[s.kind] * s.width * s.height;
    }
    totals += tail;
    return @reduce(.Add, totals);
}

/// One cache line per counter, so two threads never write the same line.
pub const PaddedCounter = struct {
    value: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0),
};

comptime {
    assert(@sizeOf(PaddedCounter) == std.atomic.cache_line);
}

pub fn countBits(word: u64) u32 {
    return @popCount(word);
}

pub fn keepSmall(values: []const u32, limit: u32, noalias out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    return kept;
}

pub fn sumAll(values: []const u64) u64 {
    var total: u64 = 0;
    for (values) |value| total +%= value;
    return total;
}

pub fn waitFor(flag: *const std.atomic.Value(u32)) void {
    // Bounded: the writer sets the flag exactly once, during start-up.
    while (true) {
        // Predictable: false on every pass but the last.
        if (flag.load(.acquire) == 1) break;
        std.atomic.spinLoopHint();
    }
}

pub fn publish(flag: *std.atomic.Value(u32)) void {
    // seq_cst: this store must be ordered against the reader's own store (Dekker).
    flag.store(1, .seq_cst);
}

pub fn checks(a: usize, b: usize) void {
    assert(a > 0);
    assert(b > 0);
    // tidy: allow(compound-assertion) the pair is one invariant and is reported as one
    assert(a < 10 and b < 10);
}
