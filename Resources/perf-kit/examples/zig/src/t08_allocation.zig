//! Topic 8: allocation. Group objects by lifetime, and hand out handles
//! instead of pointers.

const std = @import("std");
const assert = std.debug.assert;
const Allocator = std.mem.Allocator;

fn lessThan(_: void, a: []const u8, b: []const u8) bool {
    return std.mem.lessThan(u8, a, b);
}

fn countDistinctSorted(words: []const []const u8) usize {
    var distinct: usize = 0;
    for (words, 0..) |word, i| {
        distinct += @intFromBool(i == 0 or !std.mem.eql(u8, word, words[i - 1]));
    }
    return distinct;
}

// snip:arena
/// Counts the distinct words of one request, ignoring case. Every temporary
/// dies with the request, so it is allocated from `scratch` and never freed
/// one by one. The parameter name tells the caller what kind of allocator to pass.
pub fn distinctWords(scratch: Allocator, request: []const u8) Allocator.Error!usize {
    var words: std.ArrayList([]const u8) = .empty;
    var tokens = std.mem.tokenizeScalar(u8, request, ' ');
    while (tokens.next()) |word| {
        try words.append(scratch, try std.ascii.allocLowerString(scratch, word));
    }
    std.mem.sortUnstable([]const u8, words.items, {}, lessThan);
    return countDistinctSorted(words.items);
}

pub fn serve(gpa: Allocator, requests: []const []const u8) Allocator.Error!usize {
    var arena: std.heap.ArenaAllocator = .init(gpa);
    defer arena.deinit();
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWords(arena.allocator(), request);
        _ = arena.reset(.retain_capacity); // one pointer move frees every temporary
    }
    return total;
}
// endsnip

// snip:fixed_buffer
/// The same loop over a fixed buffer: the scratch memory is one array, and
/// resetting it is one store. Nothing here ever calls the backing allocator.
pub fn serveFixed(buffer: []u8, requests: []const []const u8) Allocator.Error!usize {
    var scratch: std.heap.FixedBufferAllocator = .init(buffer);
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWords(scratch.allocator(), request);
        scratch.reset();
    }
    return total;
}
// endsnip

// snip:short_sort
/// Insertion sort that shifts instead of swapping: each word is written once
/// per position it passes, and the word being placed stays in registers.
/// Meant for the short lists this module sorts; longer ones go to the
/// standard library.
fn sortWords(words: [][]const u8) void {
    if (words.len > short_sort_len_max) {
        return std.mem.sortUnstable([]const u8, words, {}, lessThan);
    }
    if (words.len < 2) return; // also keeps the range below from running backwards
    for (1..words.len) |i| {
        const word = words[i];
        var hole = i;
        while (hole > 0 and std.mem.lessThan(u8, word, words[hole - 1])) : (hole -= 1) {
            words[hole] = words[hole - 1];
        }
        words[hole] = word;
    }
}

const short_sort_len_max = 24;

pub fn distinctWordsShortSort(scratch: Allocator, request: []const u8) Allocator.Error!usize {
    var words: std.ArrayList([]const u8) = .empty;
    var tokens = std.mem.tokenizeScalar(u8, request, ' ');
    while (tokens.next()) |word| {
        try words.append(scratch, try std.ascii.allocLowerString(scratch, word));
    }
    sortWords(words.items);
    return countDistinctSorted(words.items);
}

pub fn serveShortSort(buffer: []u8, requests: []const []const u8) Allocator.Error!usize {
    var scratch: std.heap.FixedBufferAllocator = .init(buffer);
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWordsShortSort(scratch.allocator(), request);
        scratch.reset();
    }
    return total;
}
// endsnip

/// The same job with one general-purpose allocation per word.
// tidy: allow-fn(allocation-in-loop) the "before" half of the example
pub fn distinctWordsHeap(gpa: Allocator, request: []const u8) Allocator.Error!usize {
    var words: std.ArrayList([]const u8) = .empty;
    defer {
        for (words.items) |word| gpa.free(word);
        words.deinit(gpa);
    }
    var tokens = std.mem.tokenizeScalar(u8, request, ' ');
    while (tokens.next()) |word| {
        const lowered = try std.ascii.allocLowerString(gpa, word);
        errdefer gpa.free(lowered);
        try words.append(gpa, lowered);
    }
    std.mem.sortUnstable([]const u8, words.items, {}, lessThan);
    return countDistinctSorted(words.items);
}

// snip:handles
/// An index plus a generation. Copyable, 8 bytes, and checkable.
pub const Handle = struct {
    index: u32,
    generation: u32,
};

/// The pool owns the memory. The outside world only ever holds handles.
pub fn Pool(comptime T: type) type {
    return struct {
        slots: std.ArrayList(Slot) = .empty,
        free: std.ArrayList(u32) = .empty,

        const Slot = struct { generation: u32, value: ?T };
        const Self = @This();

        pub fn deinit(pool: *Self, gpa: Allocator) void {
            pool.slots.deinit(gpa);
            pool.free.deinit(gpa);
        }

        pub fn insert(pool: *Self, gpa: Allocator, value: T) Allocator.Error!Handle {
            if (pool.free.pop()) |index| {
                const slot = &pool.slots.items[index];
                slot.value = value;
                return .{ .index = index, .generation = slot.generation };
            }
            // Reserve the free-list entry now, so `remove` can never fail.
            try pool.free.ensureTotalCapacity(gpa, pool.slots.items.len + 1);
            try pool.slots.append(gpa, .{ .generation = 0, .value = value });
            return .{ .index = @intCast(pool.slots.items.len - 1), .generation = 0 };
        }

        /// A stale handle yields null. Use the pointer now; never store it.
        pub fn get(pool: *Self, handle: Handle) ?*T {
            if (handle.index >= pool.slots.items.len) return null;
            const slot = &pool.slots.items[handle.index];
            if (slot.generation != handle.generation) return null;
            return if (slot.value) |*value| value else null;
        }

        pub fn remove(pool: *Self, handle: Handle) ?T {
            const value = (pool.get(handle) orelse return null).*;
            const slot = &pool.slots.items[handle.index];
            slot.value = null;
            slot.generation += 1; // every outstanding handle to this slot is now stale
            pool.free.appendAssumeCapacity(handle.index);
            return value;
        }
    };
}
// endsnip

test "arena and heap agree" {
    const gpa = std.testing.allocator;
    const requests = [_][]const u8{ "the quick brown The fox", "", "a A a b B c", "one" };
    var expected: usize = 0;
    for (requests) |request| expected += try distinctWordsHeap(gpa, request);
    try std.testing.expectEqual(expected, try serve(gpa, &requests));
    var buffer: [4096]u8 = undefined;
    try std.testing.expectEqual(expected, try serveFixed(&buffer, &requests));
    try std.testing.expectEqual(expected, try serveShortSort(&buffer, &requests));
    try std.testing.expectEqual(@as(usize, 4 + 0 + 3 + 1), expected);
}

test "short sort agrees with the standard sort" {
    var rng: std.Random.DefaultPrng = .init(7);
    const alphabet = [_][]const u8{ "", "a", "ab", "abc", "b", "ba", "zebra", "zebras" };
    for (0..200) |_| {
        var a: [40][]const u8 = undefined;
        const len = rng.random().uintLessThan(usize, a.len + 1);
        for (a[0..len]) |*word| word.* = alphabet[rng.random().uintLessThan(usize, alphabet.len)];
        var b = a;
        sortWords(a[0..len]);
        std.mem.sortUnstable([]const u8, b[0..len], {}, lessThan);
        for (a[0..len], b[0..len]) |x, y| try std.testing.expectEqualStrings(y, x);
    }
}

test "stale handles are rejected" {
    const gpa = std.testing.allocator;
    var pool: Pool([]const u8) = .{};
    defer pool.deinit(gpa);
    const a = try pool.insert(gpa, "a");
    const b = try pool.insert(gpa, "b");
    try std.testing.expectEqualStrings("a", pool.remove(a).?);
    const c = try pool.insert(gpa, "c"); // reuses a's slot
    try std.testing.expect(pool.get(a) == null);
    try std.testing.expect(pool.remove(a) == null);
    try std.testing.expectEqualStrings("b", pool.get(b).?.*);
    try std.testing.expectEqualStrings("c", pool.get(c).?.*);
    try std.testing.expect(c.index == a.index and c.generation != a.generation);
}
