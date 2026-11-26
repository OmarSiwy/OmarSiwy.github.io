//! Prints one CSV line per measurement: language,topic,variant,unit,value.
// tidy: allow-file(line-too-long, function-too-long) a benchmark driver is one flat list of measurements

const std = @import("std");
const Io = std.Io;
const f = @import("fundamentals");
const bench = f.t07_measurement.bench;
const hide = f.t07_measurement.hide;

var stdout: *Io.Writer = undefined;

fn report(topic: []const u8, variant: []const u8, unit: []const u8, value: f64) !void {
    try stdout.print("zig,{s},{s},{s},{d:.3}\n", .{ topic, variant, unit, value });
    try stdout.flush();
}

/// Number of `write` system calls this process has made so far (Linux).
fn writeSyscalls(io: Io) ?u64 {
    var buffer: [512]u8 = undefined;
    const text = Io.Dir.cwd().readFile(io, "/proc/self/io", &buffer) catch return null;
    var lines = std.mem.tokenizeScalar(u8, text, '\n');
    while (lines.next()) |line| {
        if (std.mem.startsWith(u8, line, "syscw: ")) {
            return std.fmt.parseInt(u64, line["syscw: ".len..], 10) catch null;
        }
    }
    return null;
}

fn heapServe(gpa: std.mem.Allocator, requests: []const []const u8) usize {
    var total: usize = 0;
    for (requests) |request| total += f.t08_allocation.distinctWordsHeap(gpa, request) catch unreachable;
    return total;
}

fn arenaServe(gpa: std.mem.Allocator, requests: []const []const u8) usize {
    return f.t08_allocation.serve(gpa, requests) catch unreachable;
}

fn shortSortServe(buffer: []u8, requests: []const []const u8) usize {
    return f.t08_allocation.serveShortSort(buffer, requests) catch unreachable;
}

fn fixedServe(buffer: []u8, requests: []const []const u8) usize {
    return f.t08_allocation.serveFixed(buffer, requests) catch unreachable;
}

/// The `count` elements of `block` that start `offset` bytes past a 4 KiB boundary.
fn atPageOffset(block: []f32, offset: usize, count: usize) []f32 {
    const address = @intFromPtr(block.ptr) % 4096;
    const skip = ((offset + 4096 - address) % 4096) / @sizeOf(f32);
    return block[skip..][0..count];
}

fn searchSorted(sorted: []const u32, queries: []const u32) u64 {
    var acc: u64 = 0;
    for (queries) |q| acc += f.t09_hardware_aware.lowerBoundSorted(sorted, q) orelse 0;
    return acc;
}

fn searchTree(tree: f.t09_hardware_aware.Eytzinger, queries: []const u32) u64 {
    var acc: u64 = 0;
    for (queries) |q| acc += tree.lowerBound(q) orelse 0;
    return acc;
}

fn parallel(gpa: std.mem.Allocator, values: []const f32, threads: usize) f32 {
    return f.t06_parallelism.sumBelowParallel(gpa, values, 50, threads) catch unreachable;
}

fn counters(comptime Slot: type, gpa: std.mem.Allocator, iterations: u64) u64 {
    return f.t06_parallelism.countInSlots(Slot, gpa, 2, iterations) catch unreachable;
}

fn paddedCounters(gpa: std.mem.Allocator, iterations: u64) u64 {
    return counters(f.t06_parallelism.PaddedCounter, gpa, iterations);
}

fn bareCounters(gpa: std.mem.Allocator, iterations: u64) u64 {
    return counters(f.t06_parallelism.BareCounter, gpa, iterations);
}

fn writeUnbuffered(io: Io, lines: u32) void {
    const file = Io.Dir.cwd().openFile(io, "/dev/null", .{ .mode = .write_only }) catch unreachable;
    defer file.close(io);
    f.t12_io.writeLinesUnbuffered(io, file, lines) catch unreachable;
}

fn writeBuffered(io: Io, lines: u32) void {
    const file = Io.Dir.cwd().openFile(io, "/dev/null", .{ .mode = .write_only }) catch unreachable;
    defer file.close(io);
    f.t12_io.writeLines(io, file, lines) catch unreachable;
}

pub fn main(init: std.process.Init) !void {
    const io = init.io;
    const gpa = init.gpa;
    const arena = init.arena.allocator();
    var stdout_buffer: [256]u8 = undefined;
    var stdout_writer = Io.File.stdout().writer(io, &stdout_buffer);
    stdout = &stdout_writer.interface;
    var rng: f.Rng = .{ .state = 42 };

    // 1. Clean code.
    {
        const shapes = try f.t01_clean_code.makeShapes(arena, 1 << 16, 1);
        try report("01_clean_code", "virtual", "ns/shape", bench(io, shapes.flat.len, 50, f.t01_clean_code.totalAreaDyn, .{hide(@as([]const f.t01_clean_code.Shape, shapes.boxed))}));
        try report("01_clean_code", "switch", "ns/shape", bench(io, shapes.flat.len, 50, f.t01_clean_code.totalAreaSwitch, .{hide(@as([]const f.t01_clean_code.ShapeData, shapes.flat))}));
        try report("01_clean_code", "table", "ns/shape", bench(io, shapes.flat.len, 50, f.t01_clean_code.totalArea, .{hide(@as([]const f.t01_clean_code.ShapeData, shapes.flat))}));
    }

    // 3. Data-oriented design.
    {
        const aos = try f.t03_data_oriented.makeParticles(arena, 1 << 20, 2);
        var soa: f.t03_data_oriented.Particles = .empty;
        try soa.ensureTotalCapacity(arena, aos.len);
        for (aos) |p| soa.appendAssumeCapacity(p);
        try report("03_data_oriented", "aos", "ns/particle", bench(io, aos.len, 20, f.t03_data_oriented.integrateAos, .{ hide(aos), hide(@as(f32, 0.001)) }));
        try report("03_data_oriented", "soa", "ns/particle", bench(io, aos.len, 20, f.t03_data_oriented.integrateSoa, .{ hide(&soa), hide(@as(f32, 0.001)) }));
        try report("03_data_oriented", "soa_explicit_vectors", "ns/particle", bench(io, aos.len, 20, f.t03_data_oriented.integrateSoaVectors, .{ hide(&soa), hide(@as(f32, 0.001)) }));
    }

    // 4. Branchless.
    {
        const ints = try arena.alloc(u32, 1 << 16);
        for (ints) |*value| value.* = rng.below(100);
        const out = try arena.alloc(u32, ints.len);
        const in: []const u32 = ints;
        try report("04_branchless", "branchy", "ns/element", bench(io, in.len, 50, f.t04_branchless.filterBelowBranchy, .{ hide(in), hide(@as(u32, 50)), hide(out) }));
        try report("04_branchless", "branchless", "ns/element", bench(io, in.len, 50, f.t04_branchless.filterBelow, .{ hide(in), hide(@as(u32, 50)), hide(out) }));
        try report("04_branchless", "branchless_leveled", "ns/element", bench(io, in.len, 50, f.t04_branchless.filterBelowNoalias, .{ hide(in), hide(@as(u32, 50)), hide(out) }));
    }

    // 5 and 6. SIMD, then instruction-level parallelism, in cache.
    {
        const floats = try arena.alloc(f32, 1 << 12);
        for (floats) |*value| value.* = @floatFromInt(rng.below(100));
        const in: []const f32 = floats;
        try report("05_simd", "scalar", "ns/element", bench(io, in.len, 200, f.t05_simd.sumBelowScalar, .{ hide(in), hide(@as(f32, 50)) }));
        try report("05_simd", "scalar_select", "ns/element", bench(io, in.len, 200, f.t05_simd.sumBelowSelect, .{ hide(in), hide(@as(f32, 50)) }));
        try report("05_simd", "simd", "ns/element", bench(io, in.len, 200, f.t05_simd.sumBelow, .{ hide(in), hide(@as(f32, 50)) }));
        try report("06_parallelism", "simd_x4", "ns/element", bench(io, in.len, 200, f.t06_parallelism.sumBelowX4, .{ hide(in), hide(@as(f32, 50)) }));
    }

    // 6. Threads, out of cache.
    {
        const big = try gpa.alloc(f32, 1 << 25);
        defer gpa.free(big);
        for (big) |*value| value.* = @floatFromInt(rng.below(100));
        const in: []const f32 = big;
        try report("06_parallelism", "big_1_thread", "ns/element", bench(io, in.len, 10, parallel, .{ gpa, hide(in), 1 }));
        try report("06_parallelism", "big_2_threads", "ns/element", bench(io, in.len, 10, parallel, .{ gpa, hide(in), 2 }));
        const iterations: u64 = 20_000_000;
        try report("06_parallelism", "counters_shared_line", "ns/increment", bench(io, iterations, 5, bareCounters, .{ gpa, hide(iterations) }));
        try report("06_parallelism", "counters_padded", "ns/increment", bench(io, iterations, 5, paddedCounters, .{ gpa, hide(iterations) }));
    }

    // 8. Allocation.
    {
        const requests = try arena.alloc([]const u8, 10_000);
        @memset(requests, "The quick brown fox jumps over the lazy dog and THE other Dog");
        const in: []const []const u8 = requests;
        try report("08_allocation", "heap", "ns/request", bench(io, in.len, 30, heapServe, .{ gpa, hide(in) }));
        try report("08_allocation", "arena", "ns/request", bench(io, in.len, 30, arenaServe, .{ gpa, hide(in) }));
        const scratch_buffer = try arena.alloc(u8, 64 * 1024);
        try report("08_allocation", "arena_fixed_buffer", "ns/request", bench(io, in.len, 30, fixedServe, .{ scratch_buffer, hide(in) }));
        try report("08_allocation", "arena_leveled", "ns/request", bench(io, in.len, 30, shortSortServe, .{ scratch_buffer, hide(in) }));
    }

    // 9. Hardware-aware search, far out of cache.
    {
        const sorted = try gpa.alloc(u32, 1 << 24);
        defer gpa.free(sorted);
        for (sorted) |*value| value.* = @truncate(rng.nextU64());
        std.mem.sortUnstable(u32, sorted, {}, std.sort.asc(u32));
        const tree: f.t09_hardware_aware.Eytzinger = try .init(gpa, sorted);
        defer tree.deinit(gpa);
        const queries = try arena.alloc(u32, 1 << 20);
        for (queries) |*q| q.* = @truncate(rng.nextU64());
        try report("09_hardware_aware", "binary_search", "ns/query", bench(io, queries.len, 5, searchSorted, .{ hide(@as([]const u32, sorted)), @as([]const u32, queries) }));
        try report("09_hardware_aware", "eytzinger", "ns/query", bench(io, queries.len, 5, searchTree, .{ hide(tree), @as([]const u32, queries) }));
    }

    // 10. Working with the compiler.
    {
        const words = try arena.alloc(u64, 1 << 12);
        @memset(words, 3);
        var stats: f.t10_compiler.Stats = .{};
        try report("10_compiler", "member_accumulator", "ns/element", bench(io, words.len, 500, f.t10_compiler.Stats.addAllField, .{ hide(&stats), hide(@as([]const u64, words)) }));
        try report("10_compiler", "local_accumulator", "ns/element", bench(io, words.len, 500, f.t10_compiler.Stats.addAll, .{ hide(&stats), hide(@as([]const u64, words)) }));
        try report("10_compiler", "local_accumulator_leveled", "ns/element", bench(io, words.len, 500, f.t10_compiler.addAllVectors, .{ hide(&stats), hide(@as([]const u64, words)) }));
        // Fixed, distinct offsets within a 4 KiB page: where the allocator happens
        // to put these arrays changes the timing of identical machine code.
        const a = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 0, 1 << 12);
        const b = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 1344, 1 << 12);
        const dst = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 2688, 1 << 12);
        for (a, b, 0..) |*x, *y, i| {
            x.* = @floatFromInt(i);
            y.* = @floatFromInt(i);
        }
        try report("10_compiler", "aliased", "ns/element", bench(io, a.len, 500, f.t10_compiler.scaleAddAliased, .{ hide(dst), hide(@as([]const f32, a)), hide(@as([]const f32, b)), hide(@as(f32, 3)) }));
        try report("10_compiler", "proved", "ns/element", bench(io, a.len, 500, f.t10_compiler.scaleAdd, .{ hide(dst), hide(@as([]const f32, a)), hide(@as([]const f32, b)), hide(@as(f32, 3)) }));
    }

    // 10, continued: the fused form.
    {
        // Fixed, distinct offsets within a 4 KiB page: where the allocator happens
        // to put these arrays changes the timing of identical machine code.
        const a = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 0, 1 << 12);
        const b = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 1344, 1 << 12);
        const dst = atPageOffset(try arena.alloc(f32, (1 << 12) + 1024), 2688, 1 << 12);
        for (a, b, 0..) |*x, *y, i| {
            x.* = @floatFromInt(i);
            y.* = @floatFromInt(i);
        }
        try report("10_compiler", "proved_fused", "ns/element", bench(io, a.len, 500, f.t10_compiler.scaleAddFused, .{ hide(dst), hide(@as([]const f32, a)), hide(@as([]const f32, b)), hide(@as(f32, 3)) }));
    }

    // 12. I/O: time and number of write system calls for one million lines.
    {
        const lines: u32 = 1_000_000;
        var before = writeSyscalls(io);
        try report("12_io", "unbuffered", "ns/line", bench(io, lines, 3, writeUnbuffered, .{ io, lines }));
        if (before) |count| try report("12_io", "unbuffered", "write_syscalls/run", @as(f64, @floatFromInt(writeSyscalls(io).? - count)) / 3.0);
        before = writeSyscalls(io);
        try report("12_io", "buffered", "ns/line", bench(io, lines, 3, writeBuffered, .{ io, lines }));
        if (before) |count| try report("12_io", "buffered", "write_syscalls/run", @as(f64, @floatFromInt(writeSyscalls(io).? - count)) / 3.0);
    }
}
