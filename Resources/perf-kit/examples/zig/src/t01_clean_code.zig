//! Topic 1: clean code. The same job twice: one type per shape behind a
//! vtable, then one plain struct where the kind of shape is data.

const std = @import("std");
const assert = std.debug.assert;
const Rng = @import("root.zig").Rng;

// snip:dyn
/// Zig's interface idiom: a pointer to the object and a pointer to its vtable.
pub const Shape = struct {
    ptr: *const anyopaque,
    vtable: *const VTable,

    pub const VTable = struct {
        area: *const fn (ptr: *const anyopaque) f32,
    };

    pub fn area(shape: Shape) f32 {
        return shape.vtable.area(shape.ptr);
    }
};

pub const Circle = struct {
    radius: f32,

    fn area(ptr: *const anyopaque) f32 {
        const circle: *const Circle = @ptrCast(@alignCast(ptr));
        return std.math.pi * circle.radius * circle.radius;
    }

    pub fn shape(circle: *const Circle) Shape {
        return .{ .ptr = circle, .vtable = &.{ .area = area } };
    }
};

// Square, Rectangle and Triangle follow the same pattern.

/// One heap object and one indirect call per shape.
pub fn totalAreaDyn(shapes: []const Shape) f32 {
    var total: f32 = 0;
    for (shapes) |shape| total += shape.area();
    return total;
}
// endsnip

pub const Square = struct {
    side: f32,

    fn area(ptr: *const anyopaque) f32 {
        const square: *const Square = @ptrCast(@alignCast(ptr));
        return square.side * square.side;
    }

    pub fn shape(square: *const Square) Shape {
        return .{ .ptr = square, .vtable = &.{ .area = area } };
    }
};

pub const Rectangle = struct {
    width: f32,
    height: f32,

    fn area(ptr: *const anyopaque) f32 {
        const rectangle: *const Rectangle = @ptrCast(@alignCast(ptr));
        return rectangle.width * rectangle.height;
    }

    pub fn shape(rectangle: *const Rectangle) Shape {
        return .{ .ptr = rectangle, .vtable = &.{ .area = area } };
    }
};

pub const Triangle = struct {
    base: f32,
    height: f32,

    fn area(ptr: *const anyopaque) f32 {
        const triangle: *const Triangle = @ptrCast(@alignCast(ptr));
        return 0.5 * triangle.base * triangle.height;
    }

    pub fn shape(triangle: *const Triangle) Shape {
        return .{ .ptr = triangle, .vtable = &.{ .area = area } };
    }
};

// snip:table
pub const Kind = enum(u8) { square, rectangle, triangle, circle };

/// Every shape is the same 12 bytes. The kind is data, not a type.
pub const ShapeData = extern struct {
    kind: Kind,
    width: f32,
    height: f32, // squares and circles store their one dimension twice
};

comptime {
    assert(@sizeOf(ShapeData) == 12);
}

/// area = factor * width * height, for every kind.
const area_factor = [4]f32{ 1.0, 1.0, 0.5, std.math.pi };

pub fn totalArea(shapes: []const ShapeData) f32 {
    var total: f32 = 0;
    for (shapes) |s| total += area_factor[@backingInt(s.kind)] * s.width * s.height;
    return total;
}
// endsnip

/// The middle step: plain data, but a branch per shape.
pub fn totalAreaSwitch(shapes: []const ShapeData) f32 {
    var total: f32 = 0;
    for (shapes) |s| {
        total += switch (s.kind) {
            .square, .rectangle => s.width * s.height,
            .triangle => 0.5 * s.width * s.height,
            .circle => std.math.pi * s.width * s.height,
        };
    }
    return total;
}

pub const Shapes = struct {
    boxed: []Shape,
    flat: []ShapeData,
};

/// Builds the same shapes in both representations. Everything lives in `arena`.
pub fn makeShapes(arena: std.mem.Allocator, count: usize, seed: u64) !Shapes {
    var rng: Rng = .{ .state = seed };
    const boxed = try arena.alloc(Shape, count);
    const flat = try arena.alloc(ShapeData, count);
    for (boxed, flat) |*shape, *data| {
        const a: f32 = @floatFromInt(rng.below(8) + 1);
        const b: f32 = @floatFromInt(rng.below(8) + 1);
        switch (rng.below(4)) {
            0 => {
                const square = try arena.create(Square);
                square.* = .{ .side = a };
                shape.* = square.shape();
                data.* = .{ .kind = .square, .width = a, .height = a };
            },
            1 => {
                const rectangle = try arena.create(Rectangle);
                rectangle.* = .{ .width = a, .height = b };
                shape.* = rectangle.shape();
                data.* = .{ .kind = .rectangle, .width = a, .height = b };
            },
            2 => {
                const triangle = try arena.create(Triangle);
                triangle.* = .{ .base = a, .height = b };
                shape.* = triangle.shape();
                data.* = .{ .kind = .triangle, .width = a, .height = b };
            },
            else => {
                const circle = try arena.create(Circle);
                circle.* = .{ .radius = a };
                shape.* = circle.shape();
                data.* = .{ .kind = .circle, .width = a, .height = a };
            },
        }
    }
    assert(boxed.len == count);
    assert(flat.len == count);
    return .{ .boxed = boxed, .flat = flat };
}

test "all three agree" {
    var arena: std.heap.ArenaAllocator = .init(std.testing.allocator);
    defer arena.deinit();
    const shapes = try makeShapes(arena.allocator(), 1000, 1);
    const expected = totalAreaDyn(shapes.boxed);
    try std.testing.expectApproxEqRel(expected, totalArea(shapes.flat), 1e-5);
    try std.testing.expectApproxEqRel(expected, totalAreaSwitch(shapes.flat), 1e-5);
}
