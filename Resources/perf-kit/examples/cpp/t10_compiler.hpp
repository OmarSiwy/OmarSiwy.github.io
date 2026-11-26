// Topic 10: working with the compiler. Give the optimizer the facts it
// cannot prove.
#pragma once

#include <cstddef>
#include <cstdint>
#include <span>

#include "support.hpp"

namespace fund {

// snip:aliased
/// `dst` may overlap `a` or `b`, and `k` is a reference that a store to
/// `dst` could change. The compiler has to assume both can happen.
// tidy: allow-fn(small-type-by-reference) the "before" half of the example
inline void scale_add_aliased(float* dst, const float* a, const float* b, const float& k,
                              std::size_t count) {
    for (std::size_t i = 0; i < count; ++i) {
        dst[i] = a[i] * k + b[i];
    }
}
// endsnip

// snip:proved
/// Small values by value, and a promise that the arrays do not overlap.
// tidy: hot
inline void scale_add(float* __restrict dst, const float* __restrict a, const float* __restrict b,
                      float k, std::size_t count) {
    for (std::size_t i = 0; i < count; ++i) {
        dst[i] = a[i] * k + b[i];
    }
}
// endsnip

struct Stats {
    std::uint64_t total = 0;

    void add_all_member(std::span<const std::uint64_t> values);
    // tidy: hot
    void add_all(std::span<const std::uint64_t> values);
};

// snip:member
/// `total` lives in memory behind `this`, and the elements have the same
/// type. For all the compiler knows, `values` could contain `this->total`,
/// so it loads, adds and stores `total` on every single iteration.
inline void Stats::add_all_member(std::span<const std::uint64_t> values) {
    for (const std::uint64_t value : values) {
        total += value;
    }
}
// endsnip

// snip:local_accumulator
/// A local cannot alias anything. It stays in a register, the loop
/// vectorizes, and the member is written once.
inline void Stats::add_all(std::span<const std::uint64_t> values) {
    std::uint64_t sum = total;
    for (const std::uint64_t value : values) {
        sum += value;
    }
    total = sum;
}
// endsnip

// snip:helpers
/// Unsigned division by a constant is one shift or one multiply. The signed
/// version needs extra instructions to round toward zero.
constexpr std::uint32_t bucket(std::uint32_t offset) {
    return offset / 4096;
}

[[noreturn, gnu::cold, gnu::noinline]] void out_of_range(std::size_t index, std::size_t size);

/// The slow path is out of line and marked cold, so the hot path stays small.
inline std::uint32_t checked_get(std::span<const std::uint32_t> values, std::size_t index) {
    if (index >= values.size()) [[unlikely]] {
        out_of_range(index, values.size());
    }
    return values[index];
}
// endsnip

} // namespace fund
