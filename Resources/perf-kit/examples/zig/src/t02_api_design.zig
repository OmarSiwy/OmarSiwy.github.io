//! Topic 2: API design. One job (hex encoding) offered at three granularities.
//! Each layer is built from the one below, and the caller may enter at any of them.

const std = @import("std");
const assert = std.debug.assert;
const Allocator = std.mem.Allocator;

// snip:layers
const hex_digits = "0123456789abcdef";

/// Layer 0: the caller owns both buffers. No allocation, no I/O, no state.
pub fn encodeInto(src: []const u8, dst: []u8) void {
    assert(dst.len == src.len * 2);
    for (src, 0..) |byte, i| {
        dst[2 * i] = hex_digits[byte >> 4];
        dst[2 * i + 1] = hex_digits[byte & 0x0f];
    }
}

/// Layer 1: append to a list the caller reuses across calls.
pub fn encodeAppend(gpa: Allocator, src: []const u8, out: *std.ArrayList(u8)) Allocator.Error!void {
    encodeInto(src, try out.addManyAsSlice(gpa, src.len * 2));
}

/// Layer 2: convenience. One allocation per call, owned by the caller.
pub fn encode(gpa: Allocator, src: []const u8) Allocator.Error![]u8 {
    const dst = try gpa.alloc(u8, src.len * 2);
    encodeInto(src, dst);
    return dst;
}
// endsnip

// snip:usage
/// A hot caller enters at layer 1: one buffer for the whole batch.
pub fn encodeLines(
    gpa: Allocator,
    ids: []const [16]u8,
    out: *std.ArrayList(u8),
) Allocator.Error!void {
    out.clearRetainingCapacity();
    try out.ensureTotalCapacity(gpa, ids.len * 33); // the only allocation
    for (ids) |*id| {
        encodeInto(id, out.addManyAsArrayAssumeCapacity(32));
        out.appendAssumeCapacity('\n');
    }
}
// endsnip

test "layers agree" {
    const gpa = std.testing.allocator;
    const bytes = [_]u8{ 0x00, 0x7f, 0x80, 0xff, 0x1a };

    const owned = try encode(gpa, &bytes);
    defer gpa.free(owned);
    try std.testing.expectEqualStrings("007f80ff1a", owned);

    var fixed: [10]u8 = undefined;
    encodeInto(&bytes, &fixed);
    try std.testing.expectEqualStrings("007f80ff1a", &fixed);

    var reused: std.ArrayList(u8) = .empty;
    defer reused.deinit(gpa);
    try reused.append(gpa, 'x');
    try encodeAppend(gpa, &bytes, &reused);
    try std.testing.expectEqualStrings("x007f80ff1a", reused.items);
}

test "batch reuses one buffer" {
    const gpa = std.testing.allocator;
    const ids: [3][16]u8 = @splat(@splat(0xab));
    var out: std.ArrayList(u8) = .empty;
    defer out.deinit(gpa);
    try encodeLines(gpa, &ids, &out);
    const capacity = out.capacity;
    try encodeLines(gpa, &ids, &out);
    try std.testing.expectEqual(capacity, out.capacity);
    try std.testing.expectEqual(@as(usize, 3 * 33), out.items.len);
}
