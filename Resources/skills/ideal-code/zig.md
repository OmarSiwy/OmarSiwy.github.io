# Zig

Compiled and tested on Zig 0.16.0.

## Which loops need the block form

| Zig | Write a block for |
|---|---|
| 0.18 and later | float totals, float minimum and maximum, and first-match searches, as in SKILL.md. Plain loops vectorize again |
| 0.16 and 0.17 | those, and any loop past 32 elements whose body is only arithmetic and comparisons on the elements. These versions ship with the compiler's loop vectorizer off, so a plain `for` handles one element at a time |

On every version, a body that calls a function, looks something up by index, or stores to a computed position stays a plain loop.

A block is `@Vector(n, T)` with `n` from `block(T)` below. The compiler splits it across whatever registers the target has. Keep vectors inside function bodies; fields and parameters stay slices and arrays. Guard a block total with `values.len >= step`, as `sum` does, so short inputs skip adding up an empty block.

## A complete file

```zig
//! Readings: raw samples → totals, kept samples and the first alarm.
//!
//! Contents:
//! - `pub const SensorId = enum(u32)`
//! - `pub const Totals = struct`, `Totals.add(totals: *Totals, counts: []const u32) void`
//! - `pub fn sum(values: []const f32) f64`
//! - `pub fn firstAbove(values: []const f32, limit: f32) ?usize`
//! - `pub fn keepBelow(values: []const f32, limit: f32, out: []f32) usize`
//! - `pub fn scale(out: []f32, values: []const f32, gain: f32) void`
//! - `pub fn parseId(text: []const u8) error{NotAnId}!SensorId`

const std = @import("std");
const assert = std.debug.assert;

/// Row in the sensor table. `none` marks "no sensor" without the extra bytes of `?u32`.
pub const SensorId = enum(u32) { none = std.math.maxInt(u32), _ };

pub const Totals = struct {
    samples: u64 = 0,

    pub fn add(totals: *Totals, counts: []const u32) void {
        const step = block(u64);
        var samples = totals.samples;
        var i: usize = 0;
        if (counts.len >= step) {
            var sums: @Vector(step, u64) = @splat(0);
            while (i + step <= counts.len) : (i += step) {
                sums += @as(@Vector(step, u32), counts[i..][0..step].*);
            }
            samples += @reduce(.Add, sums);
        }
        for (counts[i..]) |count| samples += count;
        totals.samples = samples;
    }
};

/// Returns the sum of `values`, with the same bits on every CPU.
pub fn sum(values: []const f32) f64 {
    const step = block(f64);
    var total: f64 = 0;
    var i: usize = 0;
    if (values.len >= step) {
        var totals: @Vector(step, f64) = @splat(0);
        while (i + step <= values.len) : (i += step) {
            const loaded: @Vector(step, f32) = values[i..][0..step].*;
            totals += @floatCast(loaded);
        }
        total = @reduce(.Add, totals);
    }
    for (values[i..]) |value| total += value;
    return total;
}

/// Returns the index of the first value above `limit`.
pub fn firstAbove(values: []const f32, limit: f32) ?usize {
    const step = block(f32);
    const limits: @Vector(step, f32) = @splat(limit);
    var i: usize = 0;
    while (i + step <= values.len) : (i += step) {
        const loaded: @Vector(step, f32) = values[i..][0..step].*;
        if (@reduce(.Or, loaded > limits)) break; // the plain loop below finds which one
    }
    for (values[i..], i..) |value, at| if (value > limit) return at;
    return null;
}

/// Copies every value below `limit` to `out`, in order, and returns how many.
/// Writes up to `values.len` elements. Asserts that `out` is at least that long.
pub fn keepBelow(values: []const f32, limit: f32, out: []f32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    assert(kept <= values.len);
    return kept;
}

/// Asserts that the lengths are equal.
pub fn scale(out: []f32, values: []const f32, gain: f32) void {
    assert(out.len == values.len);
    const step = block(f32);
    const gains: @Vector(step, f32) = @splat(gain);
    var i: usize = 0;
    while (i + step <= values.len) : (i += step) {
        const loaded: @Vector(step, f32) = values[i..][0..step].*;
        out[i..][0..step].* = loaded * gains;
    }
    for (out[i..], values[i..]) |*o, value| o.* = value * gain;
}

/// `NotAnId`: `text` is not a decimal below `maxInt(u32)`.
pub fn parseId(text: []const u8) error{NotAnId}!SensorId {
    const raw = std.fmt.parseInt(u32, text, 10) catch return error.NotAnId;
    const id: SensorId = @enumFromInt(raw);
    return if (id == .none) error.NotAnId else id;
}

// ---- private ----

/// Elements in a block: 128 bytes of `T`. The compiler splits it across the registers it has.
fn block(comptime T: type) comptime_int {
    return @divExact(128, @sizeOf(T));
}

test "block forms match the plain loops at every length" {
    var prng: std.Random.DefaultPrng = .init(1);
    var values: [3 * block(f32) + 1]f32 = undefined;
    for (&values) |*value| value.* = prng.random().float(f32);
    for (0..values.len + 1) |len| {
        const input = values[0..len];

        var total: f64 = 0;
        for (input) |value| total += value;
        try std.testing.expectApproxEqAbs(total, sum(input), 1e-9);

        const first = for (input, 0..) |value, i| {
            if (value > 0.9) break i;
        } else null;
        try std.testing.expectEqual(first, firstAbove(input, 0.9));

        var kept: [values.len]f32 = undefined;
        var count: usize = 0;
        for (input) |value| if (value < 0.5) {
            try std.testing.expect(count < values.len);
            count += 1;
        };
        try std.testing.expectEqual(count, keepBelow(input, 0.5, kept[0..len]));
        for (kept[0..count]) |value| try std.testing.expect(value < 0.5);

        var scaled: [values.len]f32 = undefined;
        scale(scaled[0..len], input, 3);
        for (scaled[0..len], input) |got, value| try std.testing.expectEqual(value * 3, got);
    }
}

test "sum stays exact over a long input" {
    const values = try std.testing.allocator.alloc(f32, 5_000_000);
    defer std.testing.allocator.free(values);
    @memset(values, 88.5);
    try std.testing.expectEqual(88.5 * 5_000_000.0, sum(values));
}

test Totals {
    var totals: Totals = .{};
    totals.add(&.{ 1, 2, 3 });
    totals.add(&@as([100]u32, @splat(std.math.maxInt(u32))));
    try std.testing.expectEqual(6 + 100 * @as(u64, std.math.maxInt(u32)), totals.samples);
}

test parseId {
    try std.testing.expectEqual(7, @intFromEnum(try parseId("7")));
    try std.testing.expectError(error.NotAnId, parseId("4294967295"));
    try std.testing.expectError(error.NotAnId, parseId("x"));
}
```

## Other forms

```zig
const std = @import("std");
const Allocator = std.mem.Allocator;
const assert = std.debug.assert;

// Data: one array per field, narrow fields with stated ranges, size pinned.
const Part = struct {
    x: f32,
    dx: f32,
    owner: PartId, // index into the same table
    hp: u16, // 0..=1000
};
const PartId = enum(u32) { none = std.math.maxInt(u32), _ };
comptime {
    assert(@sizeOf(PartId) == 4);
}

fn move(parts: *std.MultiArrayList(Part), dt: f32) void {
    const columns = parts.slice();
    const xs = columns.items(.x);
    const dxs = columns.items(.dx);
    const Block = @Vector(32, f32); // 128 bytes
    var i: usize = 0;
    while (i + 32 <= xs.len) : (i += 32) {
        const dx: Block = dxs[i..][0..32].*;
        xs[i..][0..32].* = @as(Block, xs[i..][0..32].*) + dx * @as(Block, @splat(dt));
    }
    for (xs[i..], dxs[i..]) |*x, dx| x.* += dx * dt;
}

// Data: a removed element is replaced by the last one, so the array has no holes and no flags.
fn retire(alive: *std.MultiArrayList(Part), retired: *std.MultiArrayList(Part), gpa: Allocator, i: usize) !void {
    try retired.append(gpa, alive.get(i));
    alive.swapRemove(i);
}

// Data: flags as a bitset. `count` and `iterator` work a word at a time.
fn sumFlagged(flags: *const std.DynamicBitSetUnmanaged, values: []const u32) u64 {
    assert(flags.bit_length == values.len);
    var total: u64 = 0;
    var set = flags.iterator(.{});
    while (set.next()) |i| total += values[i];
    return total;
}

// Data: per-thread slots, each on its own cache line.
const Slot = struct { count: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0) };

// Loops: the next address is known early, so ask for it early. `rows` can be larger than the cache.
const ahead = 16; // elements between the request and the use
fn priceAll(orders: []const u32, rows: []const [8]f64, prices: []f64) void {
    assert(prices.len == orders.len);
    for (orders, prices, 0..) |order, *price, i| {
        @prefetch(&rows[orders[@min(i + ahead, orders.len - 1)]], .{});
        price.* = polynomial(rows[order], 0.5);
    }
}

fn polynomial(coefficients: [8]f64, x: f64) f64 {
    var value: f64 = 0;
    for (coefficients) |c| value = value * x + c;
    return value;
}

// Loops: each step finds the next address, so 16 searches advance together, one step each.
// Writes, for each key, how many entries of the sorted `table` are below it.
fn locateAll(table: []const f64, keys: []const f64, below: []u32) void {
    assert(table.len <= std.math.maxInt(u32));
    assert(below.len == keys.len);
    var start: usize = 0;
    while (start < keys.len) : (start += 16) {
        const end = @min(start + 16, keys.len);
        locateGroup(table, keys[start..end], below[start..end]);
    }
}

fn locateGroup(table: []const f64, keys: []const f64, below: []u32) void {
    @memset(below, 0);
    if (table.len == 0) return;
    // Every key's answer stays within `left` entries of its `below`.
    var left: u32 = @intCast(table.len);
    while (left > 1) {
        const half = left / 2;
        left -= half;
        for (keys, below) |key, *at| {
            // Only the value form of this `if` keeps the hint. Without it LLVM writes a branch.
            at.* += if (table[at.* + half - 1] < key) half: {
                @branchHint(.unpredictable);
                break :half half;
            } else 0;
            @prefetch(&table[at.* + left / 2], .{});
        }
    }
    for (keys, below) |key, *at| at.* += @intFromBool(table[at.*] < key);
}

// Memory: one arena per phase, reset each round, and capacity reserved before a counted loop.
fn longest(gpa: Allocator, lines: []const []const u8) !usize {
    var arena_state: std.heap.ArenaAllocator = .init(gpa);
    defer arena_state.deinit();
    var most: usize = 0;
    for (lines) |line| {
        defer _ = arena_state.reset(.retain_capacity);
        const arena = arena_state.allocator();
        var words: std.ArrayList([]const u8) = .empty;
        try words.ensureTotalCapacity(arena, line.len / 2 + 1);
        var it = std.mem.tokenizeScalar(u8, line, ' ');
        while (it.next()) |word| words.appendAssumeCapacity(word);
        most = @max(most, words.items.len);
    }
    return most;
}

// Branches: the rare side first, marked cold; a table for value-to-value cases.
const Unit = enum(u8) { milli, one, kilo };
const factor = std.enums.EnumArray(Unit, f32).init(.{ .milli = 1e-3, .one = 1, .kilo = 1e3 });

fn unitOf(suffix: u8) error{UnknownUnit}!Unit {
    return switch (suffix) {
        'm' => .milli,
        ' ' => .one,
        'k' => .kilo,
        else => {
            @branchHint(.cold);
            return error.UnknownUnit;
        },
    };
}

test "other forms" {
    const gpa = std.testing.allocator;
    var parts: std.MultiArrayList(Part) = .empty;
    defer parts.deinit(gpa);
    try parts.append(gpa, .{ .x = 1, .dx = 2, .owner = .none, .hp = 1000 });
    move(&parts, 0.5);
    try std.testing.expectEqual(2, parts.items(.x)[0]);
    var retired: std.MultiArrayList(Part) = .empty;
    defer retired.deinit(gpa);
    try retire(&parts, &retired, gpa, 0);
    try std.testing.expectEqual(0, parts.len);
    try std.testing.expectEqual(2, retired.items(.x)[0]);

    var flags = try std.DynamicBitSetUnmanaged.initEmpty(gpa, 3);
    defer flags.deinit(gpa);
    flags.set(0);
    flags.set(2);
    try std.testing.expectEqual(8, sumFlagged(&flags, &.{ 3, 4, 5 }));

    var prices: [2]f64 = undefined;
    priceAll(&.{ 1, 0 }, &.{ @splat(0), .{ 0, 0, 0, 0, 0, 0, 2, 1 } }, &prices);
    try std.testing.expectEqual([2]f64{ 2, 0 }, prices);

    var table: [100]f64 = undefined;
    for (&table, 0..) |*entry, i| entry.* = @floatFromInt(i / 3); // with repeats
    for (0..table.len + 1) |len| {
        var keys: [37]f64 = undefined;
        for (&keys, 0..) |*key, i| key.* = @as(f64, @floatFromInt(i)) - 1.5;
        var below: [37]u32 = undefined;
        locateAll(table[0..len], &keys, &below);
        for (keys, below) |key, got| {
            var want: u32 = 0;
            for (table[0..len]) |entry| want += @intFromBool(entry < key);
            try std.testing.expectEqual(want, got);
        }
    }

    try std.testing.expect(@sizeOf([2]Slot) == 2 * std.atomic.cache_line);
    try std.testing.expectEqual(3, try longest(gpa, &.{ "a b", "a b c", "" }));
    try std.testing.expectEqual(1e3, factor.get(try unitOf('k')));
    try std.testing.expectError(error.UnknownUnit, unitOf('x'));
}
```

## Spelling

| Form | Zig |
|---|---|
| Compile-time check | `comptime { assert(@sizeOf(Header) == 16); }` |
| Assertion | `std.debug.assert`, one condition each. In ReleaseFast a false assert is undefined behaviour, so outside data gets an error return |
| Two loops for two kinds of work | a `comptime` parameter, or an `if` around the loops |
| Value expression | `if (c) a else b`, `@min`, `@max`, `std.math.clamp`, `@intFromBool(c)` |
| Unpredictable condition | `@branchHint(.unpredictable)` inside an `if` that produces a value, as in `locateGroup` |
| Bit operations | `@popCount`, `@ctz`, `@clz` |
| No overlap between slices | `noalias` on the parameter |
| Search for one value | `std.mem.indexOfScalar`, `std.mem.indexOf` |
| Fixed set of strings | `std.StaticStringMap(V).initComptime(...)` |
| Buffered output | `file.writer(io, &buffer)` with a real buffer, then `flush` once |
| Freeing | `defer` on the line after the allocation, or `errdefer` when ownership moves to the caller |

Name an allocator parameter for its lifetime: `gpa`, `arena`, `scratch`. Give a public function a named error set, with the cause of each error in its comment.

## Docs

`//!` comes first in the file, before the imports. On a `pub` item, use the standard library's wording so a search finds it: `Asserts that ...`, `Invalidates pointers if ...`, `Caller owns the returned memory.` A test named after the declaration (`test parseId`) shows up in the generated docs as its example.

## Build

- Name the CPU: `zig build -Doptimize=ReleaseFast -Dcpu=x86_64_v3`. Without `-Dcpu`, the target is the machine doing the build.
- Run the tests twice: `zig build test`, which has every safety check on, and `zig build test -Doptimize=ReleaseFast`, or whichever mode you ship.
- Tests allocate from `std.testing.allocator`, which fails them on a leak. A function with several allocations also gets `std.testing.checkAllAllocationFailures`.
- `@setFloatMode(.optimized)` is unnecessary with the block form. Inside its scope the compiler may delete a NaN check written as `x != x`.
- 0.17 renames two builtins used above: `@intFromEnum` becomes `@backingInt`, and `@enumFromInt` becomes `@fromBackingInt`.
