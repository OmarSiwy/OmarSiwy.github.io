//! Topic 12: I/O and system calls. Cross the kernel boundary in batches.

const std = @import("std");
const Io = std.Io;

// snip:unbuffered
/// A writer with no buffer: every piece of every `print` is a system call.
// tidy: allow-fn(unbuffered-writer) the "before" half of the example
pub fn writeLinesUnbuffered(io: Io, file: Io.File, count: u32) !void {
    var writer = file.writer(io, &.{});
    const out = &writer.interface;
    for (0..count) |i| try out.print("{d}\n", .{i});
}
// endsnip

// snip:buffered
/// The buffer is an explicit argument, so its size is a visible decision.
/// 64 KiB here: one system call per 64 KiB of output.
pub fn writeLines(io: Io, file: Io.File, count: u32) !void {
    var buffer: [64 * 1024]u8 = undefined;
    var writer = file.writer(io, &buffer);
    const out = &writer.interface;
    for (0..count) |i| try out.print("{d}\n", .{i});
    try out.flush(); // the last partial buffer, and the last chance to see an error
}
// endsnip

test "both write the same bytes" {
    const io = std.testing.io;
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();

    {
        const file = try tmp.dir.createFile(io, "a.txt", .{});
        defer file.close(io);
        try writeLinesUnbuffered(io, file, 1000);
    }
    {
        const file = try tmp.dir.createFile(io, "b.txt", .{});
        defer file.close(io);
        try writeLines(io, file, 1000);
    }

    var buffer_a: [8192]u8 = undefined;
    var buffer_b: [8192]u8 = undefined;
    const a = try tmp.dir.readFile(io, "a.txt", &buffer_a);
    const b = try tmp.dir.readFile(io, "b.txt", &buffer_b);
    try std.testing.expectEqualStrings(a, b);
    try std.testing.expect(std.mem.endsWith(u8, a, "999\n"));
}
