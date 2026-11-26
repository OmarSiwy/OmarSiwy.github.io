//! Examples for "Software Fundamentals for the LLM Era". One file per topic.

const std = @import("std");

pub const layout = @import("layout.zig");
pub const t01_clean_code = @import("t01_clean_code.zig");
pub const t02_api_design = @import("t02_api_design.zig");
pub const t03_data_oriented = @import("t03_data_oriented.zig");
pub const t04_branchless = @import("t04_branchless.zig");
pub const t05_simd = @import("t05_simd.zig");
pub const t06_parallelism = @import("t06_parallelism.zig");
pub const t07_measurement = @import("t07_measurement.zig");
pub const t08_allocation = @import("t08_allocation.zig");
pub const t09_hardware_aware = @import("t09_hardware_aware.zig");
pub const t10_compiler = @import("t10_compiler.zig");
pub const t11_binary_size = @import("t11_binary_size.zig");
pub const t12_io = @import("t12_io.zig");
pub const t13_correctness = @import("t13_correctness.zig");

/// SplitMix64: small and deterministic, for tests and benchmarks.
pub const Rng = struct {
    state: u64,

    pub fn nextU64(self: *Rng) u64 {
        self.state +%= 0x9E3779B97F4A7C15;
        var z = self.state;
        z = (z ^ (z >> 30)) *% 0xBF58476D1CE4E5B9;
        z = (z ^ (z >> 27)) *% 0x94D049BB133111EB;
        return z ^ (z >> 31);
    }

    /// Uniform in [0, bound).
    pub fn below(self: *Rng, bound: u32) u32 {
        return @intCast(((self.nextU64() >> 32) * bound) >> 32);
    }
};

test {
    std.testing.refAllDecls(@This());
}
