// Topic 4: branchless programming. Turn an unpredictable branch into arithmetic.
#pragma once

#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <span>

#include "support.hpp"

namespace fund {

// snip:branchy
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
inline std::size_t filter_below_branchy(std::span<const std::uint32_t> values, std::uint32_t limit,
                                        std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    std::size_t kept = 0;
    for (const std::uint32_t value : values) {
        if (value < limit) {
            out[kept] = value;
            kept += 1;
        }
    }
    return kept;
}
// endsnip

// snip:branchless
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
// tidy: hot
inline std::size_t filter_below(std::span<const std::uint32_t> values, std::uint32_t limit,
                                std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    std::size_t kept = 0;
    for (const std::uint32_t value : values) {
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}
// endsnip

// snip:restrict
/// `out` is promised not to overlap `values`, so a store to it cannot change
/// a value that has not been read yet. The compiler is then free to read ahead.
inline std::size_t filter_below_restrict(const std::uint32_t* __restrict values, std::size_t count,
                                         std::uint32_t limit, std::uint32_t* __restrict out) {
    std::size_t kept = 0;
    for (std::size_t i = 0; i < count; ++i) {
        const std::uint32_t value = values[i];
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}
// endsnip

// snip:toolbox
/// `low <= x && x < high` with one comparison: values below `low` wrap around.
constexpr bool in_range(std::uint32_t x, std::uint32_t low, std::uint32_t high) {
    return x - low < high - low;
}

/// A table lookup instead of a chain of comparisons.
inline constexpr std::array<bool, 256> hex_digit_table = [] {
    std::array<bool, 256> table{};
    for (unsigned c = 0; c < 256; ++c) {
        table[c] = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    }
    return table;
}();

constexpr bool is_hex_digit(std::uint8_t byte) {
    return hex_digit_table[byte];
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
inline std::uint64_t pick(bool condition, std::uint64_t a, std::uint64_t b) {
    return __builtin_expect_with_probability(condition, true, 0.5) ? a : b;
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
constexpr std::uint32_t round_up_to_power_of_two(std::uint32_t x) {
    return std::bit_ceil(x);
}
// endsnip

} // namespace fund
