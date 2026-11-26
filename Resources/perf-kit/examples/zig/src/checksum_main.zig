//! Tiny CLI used to compare binary sizes across build modes.

const std = @import("std");
const fundamentals = @import("fundamentals");

pub fn main(init: std.process.Init) !void {
    const io = init.io;
    var input_buffer: [4096]u8 = undefined;
    var reader = std.Io.File.stdin().reader(io, &input_buffer);
    const input = try reader.interface.allocRemaining(init.arena.allocator(), .unlimited);

    var output_buffer: [32]u8 = undefined;
    var writer = std.Io.File.stdout().writer(io, &output_buffer);
    try writer.interface.print("{x:0>8}\n", .{fundamentals.t11_binary_size.checksum(u8, input)});
    try writer.interface.flush();
}
