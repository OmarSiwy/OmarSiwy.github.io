//! Build-time enforcement for Zig. Copy next to build.zig and call it there:
//!
//!     const perf_lint = @import("perf_lint.zig");
//!
//!     pub fn build(b: *std.Build) void {
//!         ...
//!         const lint = perf_lint.addTo(b, .{ .paths = &.{ "src", "build.zig" } });
//!         exe.step.dependOn(lint);      // no binary without a clean lint
//!         test_step.dependOn(lint);
//!     }
//!
//! `zig build lint` runs the checks alone. Two layers, either one fails the build:
//!   1. `zig fmt --check`: formatting is not a review topic.
//!   2. perf_tidy.py: the rules the compiler does not check.

const std = @import("std");

pub const Options = struct {
    /// Files and directories to check, relative to the build root.
    paths: []const []const u8,
    /// Location of perf_tidy.py, relative to the build root.
    script: []const u8 = "../../lint/perf_tidy.py",
    /// Report warning-level findings as errors too.
    strict: bool = false,
};

/// Adds a `lint` step and returns it, so other steps can depend on it.
pub fn addTo(b: *std.Build, options: Options) *std.Build.Step {
    const step = b.step("lint", "Check formatting and the performance rules");

    const lazy_paths = b.allocator.alloc(std.Build.LazyPath, options.paths.len) catch @panic("OOM");
    for (lazy_paths, options.paths) |*lazy, path| lazy.* = b.path(path);
    const format = b.addFmt(.{ .paths = lazy_paths, .check = true });
    step.dependOn(&format.step);

    const tidy = b.addSystemCommand(&.{"python3"});
    tidy.addFileArg(b.path(options.script));
    if (options.strict) tidy.addArg("--strict");
    for (options.paths) |path| tidy.addArg(path);
    tidy.setCwd(b.path("."));
    tidy.has_side_effects = true; // sources are not declared inputs: check on every build
    step.dependOn(&tidy.step);

    return step;
}
