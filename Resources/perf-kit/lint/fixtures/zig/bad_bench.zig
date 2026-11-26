// A benchmark that lets the compiler see through it. Lint fixture; never compiled.

const std = @import("std");

pub fn bench(io: std.Io, values: []const u32) i96 {
    const start = std.Io.Timestamp.now(io, .awake); // expect: benchmark-without-black-box
    var total: u32 = 0;
    for (values) |value| total +%= value;
    const elapsed = start.untilNow(io, .awake).nanoseconds;
    return elapsed + total * 0;
}
