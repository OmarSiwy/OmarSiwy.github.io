// Topic 13: correctness tooling. Every fast version keeps its slow twin,
// and a test hammers the two against each other.
#pragma once

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

#include "support.hpp"
#include "t04_branchless.hpp"

namespace fund {

// snip:asserts
/// Checks state the contract on the way in and verify the result on the way
/// out. They turn silent corruption into a crash at the line that caused it.
inline std::size_t filter_below_checked(std::span<const std::uint32_t> values, std::uint32_t limit,
                                        std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    const std::size_t kept = filter_below(values, limit, out);
    CHECK(kept <= values.size());
    CHECK(std::all_of(out.begin(), out.begin() + static_cast<std::ptrdiff_t>(kept),
                      [limit](std::uint32_t value) { return value < limit; }));
    return kept;
}
// endsnip

// snip:differential
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug. libFuzzer and the unit test both call it.
inline void check_filter(std::span<const std::uint8_t> bytes) {
    if (bytes.empty()) {
        return;
    }
    const std::uint32_t limit = bytes[0];
    const std::vector<std::uint32_t> values(bytes.begin() + 1, bytes.end());
    std::vector<std::uint32_t> fast(values.size());
    std::vector<std::uint32_t> slow(values.size());
    const std::size_t kept_fast = filter_below_checked(values, limit, fast);
    const std::size_t kept_slow = filter_below_branchy(values, limit, slow);
    CHECK(kept_fast == kept_slow);
    CHECK(std::equal(fast.begin(), fast.begin() + static_cast<std::ptrdiff_t>(kept_fast),
                     slow.begin()));
}
// endsnip

} // namespace fund
