//! Topic 3: data-oriented design. Lay the data out for the loop that reads it.

const std = @import("std");
const assert = std.debug.assert;
const Rng = @import("root.zig").Rng;

// snip:aos
/// Array of structs: 64 bytes per particle, 16 of them used by the hot loop.
pub const Particle = extern struct {
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    color: [4]u8,
    name: [28]u8,
    spawned_at: u64,
    flags: u64,
};

comptime {
    assert(@sizeOf(Particle) == 64);
}

pub fn integrateAos(particles: []Particle, dt: f32) void {
    for (particles) |*p| {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
}
// endsnip

// snip:soa
/// Struct of arrays, from the standard library: `MultiArrayList` stores
/// every field of `Particle` in its own array.
pub const Particles = std.MultiArrayList(Particle);

// tidy: hot
pub fn integrateSoa(particles: *Particles, dt: f32) void {
    const columns = particles.slice();
    for (columns.items(.x), columns.items(.vx)) |*x, vx| x.* += vx * dt;
    for (columns.items(.y), columns.items(.vy)) |*y, vy| y.* += vy * dt;
}
// endsnip

// snip:soa_vectors
/// Zig 0.16 and 0.17 ship with LLVM's loop vectorizer switched off, so the
/// plain loops above run one float at a time. Vector types make the SIMD explicit.
pub fn integrateSoaVectors(particles: *Particles, dt: f32) void {
    const columns = particles.slice();
    advance(columns.items(.x), columns.items(.vx), dt);
    advance(columns.items(.y), columns.items(.vy), dt);
}

fn advance(positions: []f32, velocities: []const f32, dt: f32) void {
    const lanes = comptime std.simd.suggestVectorLength(f32) orelse 4;
    const Vec = @Vector(lanes, f32);
    const dt_v: Vec = @splat(dt);
    var i: usize = 0;
    while (i + lanes <= positions.len) : (i += lanes) {
        const p: Vec = positions[i..][0..lanes].*;
        const v: Vec = velocities[i..][0..lanes].*;
        positions[i..][0..lanes].* = p + v * dt_v;
    }
    for (positions[i..], velocities[i..]) |*p, v| p.* += v * dt;
}
// endsnip

// snip:existence
/// No `alive` flag and no `if` in the hot loop: a particle exists exactly
/// when it is in the arrays. Killing one moves the last one into its slot.
pub fn kill(particles: *Particles, index: usize) void {
    particles.swapRemove(index);
}
// endsnip

// snip:padding
/// `extern struct` has C layout: declaration order is layout order.
/// (A plain Zig `struct` has no defined layout; the compiler may reorder it.)
// tidy: allow-fn(struct-padding) the "before" half of the example
pub const Padded = extern struct {
    a: bool, // 1 byte + 7 padding
    b: u64,
    c: bool, // 1 byte + 3 padding
    d: u32,
};

/// Largest alignment first: the same fields in 16 bytes.
pub const Packed = extern struct {
    b: u64,
    d: u32,
    a: bool,
    c: bool,
};

comptime {
    assert(@sizeOf(Padded) == 24);
    assert(@sizeOf(Packed) == 16);
}
// endsnip

pub fn makeParticles(gpa: std.mem.Allocator, count: usize, seed: u64) ![]Particle {
    var rng: Rng = .{ .state = seed };
    const particles = try gpa.alloc(Particle, count);
    for (particles, 0..) |*p, i| {
        p.* = .{
            .x = @floatFromInt(rng.below(1000)),
            .y = @floatFromInt(rng.below(1000)),
            .vx = @floatFromInt(rng.below(16)),
            .vy = @floatFromInt(rng.below(16)),
            .color = .{ 1, 2, 3, 4 },
            .name = @splat('p'),
            .spawned_at = i,
            .flags = 0,
        };
    }
    return particles;
}

test "both layouts agree, and kill keeps the arrays dense" {
    const gpa = std.testing.allocator;
    const aos = try makeParticles(gpa, 1000, 7);
    defer gpa.free(aos);
    var soa: Particles = .empty;
    defer soa.deinit(gpa);
    for (aos) |p| try soa.append(gpa, p);

    var soa_vectors = try soa.clone(gpa);
    defer soa_vectors.deinit(gpa);
    integrateSoaVectors(&soa_vectors, 0.5);
    integrateAos(aos, 0.5);
    integrateSoa(&soa, 0.5);
    try std.testing.expectEqualSlices(f32, soa.items(.x), soa_vectors.items(.x));
    try std.testing.expectEqualSlices(f32, soa.items(.y), soa_vectors.items(.y));
    for (aos, soa.items(.x), soa.items(.y)) |p, x, y| {
        try std.testing.expectEqual(p.x, x);
        try std.testing.expectEqual(p.y, y);
    }

    const last_x = soa.items(.x)[soa.len - 1];
    kill(&soa, 1);
    try std.testing.expectEqual(@as(usize, 999), soa.len);
    try std.testing.expectEqual(last_x, soa.items(.x)[1]);
}
