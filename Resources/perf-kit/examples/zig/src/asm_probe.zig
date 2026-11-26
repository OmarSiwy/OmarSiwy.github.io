//! Exported wrappers, so each example can be read in isolation:
//!   zig build-obj -OReleaseFast -mcpu=x86_64_v3 -fstrip -femit-asm=probe.s -fno-emit-bin src/asm_probe.zig
// tidy: allow-file(line-too-long) one probe per line reads as a table

const clean = @import("t01_clean_code.zig");
const dod = @import("t03_data_oriented.zig");
const branchless = @import("t04_branchless.zig");
const simd = @import("t05_simd.zig");
const parallel = @import("t06_parallelism.zig");
const compiler = @import("t10_compiler.zig");

export fn probe_table(ptr: [*]const clean.ShapeData, len: usize) f32 {
    return clean.totalArea(ptr[0..len]);
}

export fn probe_scalar(ptr: [*]const f32, len: usize, limit: f32) f32 {
    return simd.sumBelowScalar(ptr[0..len], limit);
}

export fn probe_scalar_select(ptr: [*]const f32, len: usize, limit: f32) f32 {
    return simd.sumBelowSelect(ptr[0..len], limit);
}

export fn probe_simd(ptr: [*]const f32, len: usize, limit: f32) f32 {
    return simd.sumBelow(ptr[0..len], limit);
}

export fn probe_x4(ptr: [*]const f32, len: usize, limit: f32) f32 {
    return parallel.sumBelowX4(ptr[0..len], limit);
}

export fn probe_filter_noalias(ptr: [*]const u32, len: usize, limit: u32, out: [*]u32) usize {
    return branchless.filterBelowNoalias(ptr[0..len], limit, out[0..len]);
}

export fn probe_filter(ptr: [*]const u32, len: usize, limit: u32, out: [*]u32) usize {
    return branchless.filterBelow(ptr[0..len], limit, out[0..len]);
}

export fn probe_aos(ptr: [*]dod.Particle, len: usize, dt: f32) void {
    dod.integrateAos(ptr[0..len], dt);
}

export fn probe_scale_add(dst: [*]f32, a: [*]const f32, b: [*]const f32, len: usize, k: f32) void {
    compiler.scaleAdd(dst[0..len], a[0..len], b[0..len], k);
}

export fn probe_scale_add_fused(dst: [*]f32, a: [*]const f32, b: [*]const f32, len: usize, k: f32) void {
    compiler.scaleAddFused(dst[0..len], a[0..len], b[0..len], k);
}

export fn probe_add_all(stats: *compiler.Stats, ptr: [*]const u64, len: usize) void {
    stats.addAll(ptr[0..len]);
}
