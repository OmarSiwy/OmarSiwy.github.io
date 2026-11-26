// Every block below breaks one rule. `expect:` names the finding the linter
// must report on that line (or on the next line when it stands alone).
// This file is a lint fixture; it is never compiled.

const std = @import("std");
const assert = std.debug.assert;

// expect: function-too-long, missing-assertion
pub fn tooLong(input: []const u32) u32 {
    var t: u32 = 0;
    t += input[0];
    t += input[1];
    t += input[2];
    t += input[3];
    t += input[4];
    t += input[5];
    t += input[6];
    t += input[7];
    t += input[8];
    t += input[9];
    t += input[10];
    t += input[11];
    t += input[12];
    t += input[13];
    t += input[14];
    t += input[15];
    t += input[16];
    t += input[17];
    t += input[18];
    t += input[19];
    t += input[20];
    t += input[21];
    t += input[22];
    t += input[23];
    t += input[24];
    t += input[25];
    t += input[26];
    t += input[27];
    t += input[28];
    t += input[29];
    t += input[30];
    t += input[31];
    t += input[32];
    t += input[33];
    t += input[34];
    t += input[35];
    t += input[36];
    t += input[37];
    t += input[38];
    t += input[39];
    t += input[40];
    t += input[41];
    t += input[42];
    t += input[43];
    t += input[44];
    t += input[45];
    t += input[46];
    t += input[47];
    t += input[48];
    t += input[49];
    t += input[50];
    t += input[51];
    t += input[52];
    t += input[53];
    t += input[54];
    t += input[55];
    t += input[56];
    t += input[57];
    t += input[58];
    t += input[59];
    t += input[60];
    t += input[61];
    t += input[62];
    t += input[63];
    t += input[64];
    t += input[65];
    t += input[66];
    t += input[67];
    t += input[68];
    t += input[69];
    t += input[70];
    return t;
}

// expect: line-too-long
pub fn longLine(a: u32, b: u32) u32 { return (a *% b +% a) *% (b +% a *% b +% a) *% (b +% a *% b +% a) *% b; }

// expect: too-many-parameters
pub fn many(a: u32, b: u32, c: u32, d: u32, e: u32, f: u32, g: u32) u32 {
    return a + b + c + d + e + f + g;
}

// expect: bool-parameters
pub fn flags(data: []const u8, reverse: bool, strict: bool) usize {
    return data.len + @intFromBool(reverse) + @intFromBool(strict);
}

// expect: recursion
pub fn depth(node: usize, parents: []const usize) usize {
    return if (node == 0) 0 else 1 + depth(parents[node], parents);
}

// expect: large-generic-function
pub fn genericBody(comptime T: type, items: []const T) u64 {
    assert(items.len > 0);
    var a: u64 = items[0];
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    a ^= a << 19;
    a ^= a >> 20;
    a ^= a << 21;
    a ^= a >> 22;
    a ^= a << 23;
    a ^= a >> 24;
    return a;
}

// expect: inline-always-large
pub inline fn forced(x: u64) u64 {
    assert(x != 0);
    var a = x;
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    return a;
}

// tidy: hot
pub fn hotDispatch(shapes: []const *const fn () f32) f32 { // expect: dynamic-dispatch-in-hot-path
    var total: f32 = 0;
    for (shapes) |area| {
        total += area(); // expect: float-reduction-single-chain
    }
    return total;
}

pub const Scene = struct {
    rows: std.ArrayList(std.ArrayList(f32)), // expect: nested-growable
    hits: [8]std.atomic.Value(u64), // expect: atomic-array-unpadded
    queue: std.DoublyLinkedList, // expect: linked-list
};

// tidy: hot
pub fn hotLookup(gpa: std.mem.Allocator, keys: []const u32, scale: u32, lock: *std.Thread.Mutex) !u32 { // expect: line-too-long, lock-in-hot-path
    const seen = try gpa.alloc(u32, keys.len); // expect: allocation-in-hot-path
    defer gpa.free(seen);
    var total: u32 = 0;
    for (keys) |key| {
        if (key > 10) { // expect: branch-in-hot-loop
            total += scale / key; // expect: division-in-hot-loop
        }
    }
    lock.lock();
    defer lock.unlock();
    return total;
}

pub fn countBits(word_in: u64) u32 {
    var word = word_in;
    var count: u32 = 0;
    while (word != 0) {
        word &= word - 1; // expect: manual-bit-trick
        count += 1;
    }
    return count;
}

pub fn squares(gpa: std.mem.Allocator, count: u32) !std.ArrayList(u32) {
    var out: std.ArrayList(u32) = .empty; // expect: missing-reserve
    for (0..count) |i| {
        try out.append(gpa, @intCast(i * i)); // expect: allocation-in-loop
    }
    return out;
}

pub fn report(io: std.Io, dir: std.Io.Dir, out: *std.Io.Writer, values: []const u32) !void {
    for (values) |value| {
        std.debug.print("{d}\n", .{value}); // expect: print-in-loop
        try out.flush(); // expect: flush-in-loop
        const file = try dir.openFile(io, "x", .{}); // expect: io-call-in-loop
        file.close(io);
    }
}

pub fn checks(a: usize, b: usize, flag: *std.atomic.Value(u32)) void {
    assert(a > 0 and b > 0); // expect: compound-assertion
    flag.store(1, .seq_cst); // expect: seqcst-unjustified
    mayFail() catch {}; // expect: swallowed-error
}

pub fn spin(flag: *const std.atomic.Value(u32)) void {
    while (true) { // expect: unbounded-loop
        if (flag.load(.monotonic) == 1) break;
    }
}

pub fn sum8(values: *const [8]f32) f32 {
    const v: @Vector(8, f32) = values.*; // expect: fixed-vector-width
    @prefetch(values, .{}); // expect: default-prefetch-options
    return @reduce(.Add, v);
}

pub fn scratch() std.mem.Allocator {
    return std.heap.page_allocator; // expect: global-allocator-in-library
}

pub const Stats = struct { total: u64 };

pub fn addAll(stats: *Stats, values: []const u64) void {
    for (values) |value| stats.total += value; // expect: member-accumulator
}

pub fn writeAll(io: std.Io, file: std.Io.File, lines: []const []const u8) !void {
    var writer = file.writer(io, &.{}); // expect: unbuffered-writer
    try writer.interface.writeAll(lines[0]);
}

pub fn fastSum(values: []const f32) f32 {
    @setFloatMode(.optimized); // expect: float-mode-unjustified
    return values[0] + values[1];
}

pub const Padded = extern struct { // expect: struct-padding
    a: bool,
    b: u64,
    c: bool,
    d: u32,
};

pub const Monster = struct { // expect: bool-heavy-struct
    health: u32,
    alive: bool,
    visible: bool,
    hostile: bool,
};

pub fn silenced(a: usize, b: usize) void {
    // expect: allow-without-reason
    // tidy: allow(compound-assertion)
    assert(a > 0 and b > 0);
}
