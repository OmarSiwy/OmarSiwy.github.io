//! Topic 9: hardware-aware algorithms. A binary search that counts cache
//! misses instead of comparisons.

const std = @import("std");
const assert = std.debug.assert;
const Allocator = std.mem.Allocator;
const Rng = @import("root.zig").Rng;

// snip:eytzinger
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
pub const Eytzinger = struct {
    slots: []u32,

    pub fn init(gpa: Allocator, sorted: []const u32) Allocator.Error!Eytzinger {
        assert(std.sort.isSorted(u32, sorted, {}, std.sort.asc(u32)));
        const slots = try gpa.alloc(u32, sorted.len + 1);
        slots[0] = 0;
        var next: usize = 0;
        fill(slots, sorted, &next, 1);
        assert(next == sorted.len);
        return .{ .slots = slots };
    }

    pub fn deinit(tree: Eytzinger, gpa: Allocator) void {
        gpa.free(tree.slots);
    }

    /// The smallest stored value that is >= target.
    // tidy: hot
    pub fn lowerBound(tree: Eytzinger, target: u32) ?u32 {
        const slots = tree.slots;
        var k: usize = 1;
        while (k < slots.len) {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            const ahead: [*]const u8 = @ptrFromInt(@intFromPtr(slots.ptr) +% 64 * k);
            @prefetch(ahead, .{ .rw = .read, .locality = 3, .cache = .data });
            k = 2 * k + @intFromBool(slots[k] < target); // no branch to mispredict
        }
        k >>= @intCast(@ctz(~k) + 1); // undo the final run of right turns
        return if (k != 0) slots[k] else null;
    }

    /// In-order walk of the implicit tree.
    // tidy: allow-fn(recursion) depth is log2(n): at most 33 frames for a 32-bit count
    fn fill(slots: []u32, sorted: []const u32, next: *usize, k: usize) void {
        if (k < slots.len) {
            fill(slots, sorted, next, 2 * k);
            slots[k] = sorted[next.*];
            next.* += 1;
            fill(slots, sorted, next, 2 * k + 1);
        }
    }
};
// endsnip

/// Baseline: the standard library's binary search on the sorted array.
pub fn lowerBoundSorted(sorted: []const u32, target: u32) ?u32 {
    const index = std.sort.lowerBound(u32, sorted, target, order);
    return if (index < sorted.len) sorted[index] else null;
}

fn order(target: u32, item: u32) std.math.Order {
    return std.math.order(target, item);
}

test "matches binary search" {
    const gpa = std.testing.allocator;
    var rng: Rng = .{ .state = 21 };
    for ([_]usize{ 0, 1, 2, 3, 15, 16, 17, 100, 1000 }) |len| {
        const sorted = try gpa.alloc(u32, len);
        defer gpa.free(sorted);
        for (sorted) |*value| value.* = rng.below(5000);
        std.mem.sortUnstable(u32, sorted, {}, std.sort.asc(u32));
        const tree: Eytzinger = try .init(gpa, sorted);
        defer tree.deinit(gpa);
        var target: u32 = 0;
        while (target < 5200) : (target += 7) {
            try std.testing.expectEqual(lowerBoundSorted(sorted, target), tree.lowerBound(target));
        }
    }
}
