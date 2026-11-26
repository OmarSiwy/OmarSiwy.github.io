const std = @import("std");
const perf_lint = @import("perf_lint.zig");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});
    const strip = b.option(bool, "strip", "Omit debug symbols from the executables");

    const lib = b.addModule("fundamentals", .{
        .root_source_file = b.path("src/root.zig"),
        .target = target,
        .optimize = optimize,
    });

    // snip:lint
    // No tests and no binaries without a clean lint.
    const lint = perf_lint.addTo(b, .{ .paths = &.{ "src", "build.zig", "perf_lint.zig" } });
    b.getInstallStep().dependOn(lint);
    // endsnip

    const tests = b.addTest(.{ .root_module = lib });
    const test_step = b.step("test", "Run every example's tests");
    test_step.dependOn(&b.addRunArtifact(tests).step);
    test_step.dependOn(lint);

    const bench = b.addExecutable(.{
        .name = "bench",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/bench.zig"),
            .target = target,
            .optimize = optimize,
            .imports = &.{.{ .name = "fundamentals", .module = lib }},
        }),
    });
    b.installArtifact(bench);
    const bench_step = b.step("bench", "Run the benchmarks");
    bench_step.dependOn(&b.addRunArtifact(bench).step);

    const checksum = b.addExecutable(.{
        .name = "checksum",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/checksum_main.zig"),
            .target = target,
            .optimize = optimize,
            .strip = strip,
            .imports = &.{.{ .name = "fundamentals", .module = lib }},
        }),
    });
    b.installArtifact(checksum);
}
