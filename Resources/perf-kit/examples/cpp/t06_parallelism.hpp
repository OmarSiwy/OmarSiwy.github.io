// Topic 6: parallelism. First inside one core, then across cores.
#pragma once

#include <immintrin.h>

#include <algorithm>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <numeric>
#include <span>
#include <thread>
#include <vector>

#include "t05_simd.hpp"

namespace fund {

// snip:ilp
/// Four accumulators: four additions in flight at once instead of one.
// tidy: hot
[[gnu::target("avx2")]] inline float sum_below_x4_avx2(std::span<const float> values, float limit) {
    const __m256 limit_v = _mm256_set1_ps(limit);
    __m256 sums[4] = {_mm256_setzero_ps(), _mm256_setzero_ps(), _mm256_setzero_ps(),
                      _mm256_setzero_ps()};
    std::size_t i = 0;
    for (; i + 32 <= values.size(); i += 32) {
        for (std::size_t lane = 0; lane < 4; ++lane) { // independent dependency chains
            const __m256 v = _mm256_loadu_ps(values.data() + i + 8 * lane);
            sums[lane] =
                _mm256_add_ps(sums[lane], _mm256_and_ps(_mm256_cmp_ps(v, limit_v, _CMP_LT_OQ), v));
        }
    }
    const __m256 total =
        _mm256_add_ps(_mm256_add_ps(sums[0], sums[1]), _mm256_add_ps(sums[2], sums[3]));
    return horizontal_sum(total) + sum_below_avx2(values.subspan(i), limit);
}
// endsnip

inline float sum_below_x4(std::span<const float> values, float limit) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? sum_below_x4_avx2(values, limit) : sum_below_scalar(values, limit);
}

// snip:threads
/// 256 KiB of float: a block stays in the cache of the core that claimed it.
inline constexpr std::size_t block_elements = std::size_t{1} << 16;

/// One worker: claims blocks through the shared cursor, keeps its total private.
inline float sum_claimed_blocks(std::span<const float> values, float limit,
                                std::atomic<std::size_t>& cursor) {
    float local = 0.0f;
    for (;;) { // bounded: ends when the cursor passes the end of `values`
        const std::size_t start = cursor.fetch_add(block_elements, std::memory_order_relaxed);
        if (start >= values.size()) {
            return local;
        }
        const std::size_t count = std::min(block_elements, values.size() - start);
        local += sum_below_x4(values.subspan(start, count), limit);
    }
}

/// Nothing is written to shared memory inside a worker's loop: each thread
/// stores its total once, at the end.
inline float sum_below_parallel(std::span<const float> values, float limit, unsigned threads) {
    CHECK(threads > 0);
    std::atomic<std::size_t> cursor{0};
    std::vector<float> totals(threads, 0.0f);
    {
        std::vector<std::jthread> workers;
        workers.reserve(threads);
        for (float& total : totals) {
            workers.emplace_back([&total, &cursor, values, limit] {
                total = sum_claimed_blocks(values, limit, cursor);
            });
        }
    } // every jthread joins here
    return std::accumulate(totals.begin(), totals.end(), 0.0f);
}
// endsnip

// snip:padded
/// When threads must write shared slots, give each slot its own cache line.
struct alignas(64) PaddedCounter {
    std::atomic<std::uint64_t> value{0};
};
// endsnip

/// Each thread bumps its own slot. `Slot` decides whether the slots share a line.
template <typename Slot>
void bump(Slot& slot, std::uint64_t iterations) {
    for (std::uint64_t i = 0; i < iterations; ++i) {
        slot.value.fetch_add(1, std::memory_order_relaxed);
    }
}

template <typename Slot>
std::uint64_t count_in_slots(unsigned threads, std::uint64_t iterations) {
    CHECK(threads > 0);
    std::vector<Slot> slots(threads);
    {
        std::vector<std::jthread> workers;
        workers.reserve(threads);
        for (Slot& slot : slots) {
            workers.emplace_back([&slot, iterations] { bump(slot, iterations); });
        }
    }
    std::uint64_t total = 0;
    for (const Slot& slot : slots) {
        total += slot.value.load(std::memory_order_relaxed);
    }
    CHECK(total == threads * iterations);
    return total;
}

struct BareCounter {
    std::atomic<std::uint64_t> value{0};
};

} // namespace fund
