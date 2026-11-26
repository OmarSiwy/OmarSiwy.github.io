//! Topic 7: measurement. A benchmark harness small enough to trust.

const std = @import("std");
const Io = std.Io;

// snip:bench
/// Calls `work` with `args` `runs` times and returns the fastest run in
/// nanoseconds per element. Noise only ever adds time, so the minimum is
/// the best estimate.
pub fn bench(io: Io, elements: usize, runs: u32, comptime work: anytype, args: anytype) f64 {
    std.debug.assert(elements > 0);
    std.debug.assert(runs > 0);
    var best = std.math.inf(f64);
    for (0..runs) |_| {
        const start = Io.Timestamp.now(io, .awake);
        const result = @call(.auto, work, args);
        std.mem.doNotOptimizeAway(result); // "used": the call cannot be deleted
        const elapsed = start.durationTo(Io.Timestamp.now(io, .awake));
        best = @min(best, @as(f64, @floatFromInt(elapsed.nanoseconds)));
    }
    return best / @as(f64, @floatFromInt(elements));
}

/// Hides a value from constant propagation: after this call the compiler
/// must assume it could be anything.
pub fn hide(value: anytype) @TypeOf(value) {
    var copy = value;
    std.mem.doNotOptimizeAway(&copy);
    return copy;
}
// endsnip

test "bench returns a non-negative time" {
    const values: [4096]f32 = @splat(1.0);
    const sumBelow = @import("t05_simd.zig").sumBelow;
    const input: []const f32 = &values;
    const ns = bench(std.testing.io, values.len, 5, sumBelow, .{ hide(input), hide(@as(f32, 50)) });
    try std.testing.expect(ns >= 0);
}
