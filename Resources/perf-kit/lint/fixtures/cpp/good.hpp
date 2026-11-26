// The same jobs as bad.cpp, written so that no rule fires. Lint fixture.
// tidy: hot-file
#pragma once

#include <array>
#include <atomic>
#include <bit>
#include <cassert>
#include <cstddef>
#include <cstdint>
#include <immintrin.h>
#include <span>

/// Plain data: the kind is a small integer, so one table replaces dispatch.
struct ShapeData {
    float width;
    float height;
    std::uint32_t kind;
};
static_assert(sizeof(ShapeData) == 12);

inline constexpr std::array<float, 4> area_factor{1.0f, 1.0f, 0.5f, 3.1415927f};

inline float total_area(std::span<const ShapeData> shapes) {
    std::array<float, 4> totals{}; // four chains: the adds overlap in the pipeline
    std::size_t i = 0;
    for (; i + 4 <= shapes.size(); i += 4) {
        for (std::size_t lane = 0; lane < 4; ++lane) {
            const ShapeData& s = shapes[i + lane];
            totals[lane] += area_factor[s.kind] * s.width * s.height;
        }
    }
    float total = (totals[0] + totals[1]) + (totals[2] + totals[3]);
    for (; i < shapes.size(); ++i) {
        const float area = area_factor[shapes[i].kind] * shapes[i].width * shapes[i].height;
        total = total + area;
    }
    return total;
}

/// One cache line per counter, so two threads never write the same line.
struct alignas(64) PaddedCounter {
    std::atomic<std::uint64_t> value{0};
};
static_assert(sizeof(PaddedCounter) == 64);

inline int count_bits(std::uint64_t word) { return std::popcount(word); }

inline std::size_t keep_small(std::span<const std::uint32_t> values, std::uint32_t limit,
                              std::span<std::uint32_t> out) {
    assert(out.size() >= values.size());
    std::size_t kept = 0;
    for (const std::uint32_t value : values) {
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}

[[gnu::target("avx2")]] inline float first_avx2(const float* values) {
    return _mm256_cvtss_f32(_mm256_loadu_ps(values));
}

inline float first(const float* values) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? first_avx2(values) : values[0];
}

inline void wait_for(const std::atomic<int>& flag) {
    // Bounded: the writer sets the flag exactly once, during start-up.
    for (;;) {
        // Predictable: false on every pass but the last.
        if (flag.load(std::memory_order_acquire) == 1) break;
        _mm_pause();
    }
}

inline void publish(std::atomic<int>& flag) {
    // seq_cst: this store must be ordered against the reader's own store (Dekker).
    flag.store(1, std::memory_order_seq_cst);
}

inline void checks(int a, int b) {
    assert(a > 0);
    assert(b > 0);
    // tidy: allow(compound-assertion) the pair is one invariant and is reported as one
    assert(a < 10 && b < 10);
}
