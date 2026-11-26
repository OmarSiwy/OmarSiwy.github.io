// Shared helpers for the examples: always-on checks and a small PRNG.
#pragma once

#include <cstdint>
#include <cstdio>
#include <cstdlib>

namespace fund {

// snip:check
/// The failure path is out of line and cold, so a check costs the hot path
/// one compare and one never-taken branch.
[[noreturn, gnu::cold, gnu::noinline]] inline void check_failed(const char* what, const char* file,
                                                                int line) {
    (void)std::fprintf(stderr, "%s:%d: check failed: %s\n", file, line, what);
    std::abort();
}

/// Unlike `assert`, this stays on in release builds.
#define CHECK(condition)                                                                           \
    ((condition) ? static_cast<void>(0) : ::fund::check_failed(#condition, __FILE__, __LINE__))
// endsnip

/// SplitMix64: small and deterministic, for tests and benchmarks.
struct Rng {
    std::uint64_t state;

    std::uint64_t next_u64() {
        state += 0x9E3779B97F4A7C15ULL;
        std::uint64_t z = state;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }

    /// Uniform in [0, bound).
    std::uint32_t below(std::uint32_t bound) {
        return static_cast<std::uint32_t>(((next_u64() >> 32) * bound) >> 32);
    }
};

} // namespace fund
