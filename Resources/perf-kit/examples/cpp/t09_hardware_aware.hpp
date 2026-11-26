// Topic 9: hardware-aware algorithms. A binary search that counts cache
// misses instead of comparisons.
#pragma once

#include <algorithm>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <vector>

#include "support.hpp"

namespace fund {

// snip:eytzinger
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
class Eytzinger {
public:
    explicit Eytzinger(std::span<const std::uint32_t> sorted) : slots_(sorted.size() + 1) {
        CHECK(std::is_sorted(sorted.begin(), sorted.end()));
        std::size_t next = 0;
        fill(sorted, next, 1);
        CHECK(next == sorted.size());
    }

    /// The smallest stored value that is >= target.
    // tidy: hot
    [[nodiscard]] std::optional<std::uint32_t> lower_bound(std::uint32_t target) const {
        const std::uint32_t* slots = slots_.data();
        const std::size_t count = slots_.size();
        std::size_t k = 1;
        while (k < count) {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            // Integer arithmetic on purpose: the address may lie past the array,
            // where pointer arithmetic would be undefined. A prefetch never faults.
            const std::uintptr_t ahead = reinterpret_cast<std::uintptr_t>(slots) + 64 * k;
            // NOLINTNEXTLINE(performance-no-int-to-ptr)
            __builtin_prefetch(reinterpret_cast<const void*>(ahead));
            k = 2 * k + static_cast<std::size_t>(slots[k] < target); // no branch to mispredict
        }
        k >>= std::countr_one(k) + 1; // undo the final run of right turns
        return k != 0 ? std::optional{slots[k]} : std::nullopt;
    }

private:
    /// In-order walk of the implicit tree.
    // tidy: allow-fn(recursion) depth is log2(n): at most 33 frames for a 32-bit count
    // NOLINTNEXTLINE(misc-no-recursion)
    void fill(std::span<const std::uint32_t> sorted, std::size_t& next, std::size_t k) {
        if (k < slots_.size()) {
            fill(sorted, next, 2 * k);
            slots_[k] = sorted[next++];
            fill(sorted, next, 2 * k + 1);
        }
    }

    std::vector<std::uint32_t> slots_;
};
// endsnip

/// Baseline: the standard library's binary search on the sorted array.
inline std::optional<std::uint32_t> lower_bound_sorted(std::span<const std::uint32_t> sorted,
                                                       std::uint32_t target) {
    const auto it = std::lower_bound(sorted.begin(), sorted.end(), target);
    return it != sorted.end() ? std::optional{*it} : std::nullopt;
}

} // namespace fund
