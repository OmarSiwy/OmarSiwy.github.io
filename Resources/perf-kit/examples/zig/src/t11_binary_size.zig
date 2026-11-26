//! Topic 11: binary size. Pay for the generic shell many times and for the
//! real work once.

const std = @import("std");

// snip:shell
/// Generic shell: one copy per element type, but each copy is a single call.
pub fn checksum(comptime T: type, items: []const T) u32 {
    return adler32(std.mem.sliceAsBytes(items));
}

/// Non-generic core: compiled exactly once, whoever calls it.
// tidy: hot
noinline fn adler32(data: []const u8) u32 {
    const modulus = 65_521;
    var a: u32 = 1;
    var b: u32 = 0;
    var rest = data;
    // 5552 is the longest run that cannot overflow u32 before the modulo.
    while (rest.len > 0) {
        const block = rest[0..@min(rest.len, 5552)];
        for (block) |byte| {
            a += byte;
            b += a;
        }
        a %= modulus;
        b %= modulus;
        rest = rest[block.len..];
    }
    return (b << 16) | a;
}
// endsnip

test "known vector" {
    try std.testing.expectEqual(@as(u32, 0x11E60398), checksum(u8, "Wikipedia"));
    try std.testing.expectEqual(@as(u32, 1), checksum(u8, ""));
    // Same bytes seen through a wider element type.
    const words = [_]u16{ 0x6957, 0x696b };
    try std.testing.expectEqual(checksum(u8, "Wiki"), checksum(u16, &words));
}

test "long input does not overflow" {
    const data: [100_000]u8 = @splat(0xff);
    var a: u64 = 1;
    var b: u64 = 0;
    for (data) |byte| {
        a = (a + byte) % 65_521;
        b = (b + a) % 65_521;
    }
    try std.testing.expectEqual((b << 16) | a, @as(u64, checksum(u8, &data)));
}
