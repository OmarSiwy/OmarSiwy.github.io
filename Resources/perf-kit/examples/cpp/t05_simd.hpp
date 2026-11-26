// Topic 5: SIMD with intrinsics. The vector code is compiled for AVX2 and
// chosen at run time, so the same binary still runs on older CPUs.
#pragma once

#include <immintrin.h>

#include <bit>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>

namespace fund {

// snip:scalar
/// Reference version: the sum of every value below `limit`.
inline float sum_below_scalar(std::span<const float> values, float limit) {
    float sum = 0.0f;
    for (const float value : values) {
        if (value < limit) {
            sum += value;
        }
    }
    return sum;
}
// endsnip

// snip:scalar_select
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
inline float sum_below_select(std::span<const float> values, float limit) {
    float sum = 0.0f;
    for (const float value : values) {
        sum += value < limit ? value : 0.0f;
    }
    return sum;
}
// endsnip

/// Adds the eight lanes of `v`.
[[gnu::target("avx2")]] inline float horizontal_sum(__m256 v) {
    __m128 s = _mm_add_ps(_mm256_castps256_ps128(v), _mm256_extractf128_ps(v, 1));
    s = _mm_add_ps(s, _mm_movehl_ps(s, s));
    s = _mm_add_ss(s, _mm_movehdup_ps(s));
    return _mm_cvtss_f32(s);
}

// snip:simd
/// Eight floats per instruction. `target("avx2")` compiles just this
/// function for AVX2, whatever flags the rest of the file uses.
[[gnu::target("avx2")]] inline float sum_below_avx2(std::span<const float> values, float limit) {
    const __m256 limit_v = _mm256_set1_ps(limit);
    __m256 sum = _mm256_setzero_ps();
    std::size_t i = 0;
    for (; i + 8 <= values.size(); i += 8) {
        const __m256 v = _mm256_loadu_ps(values.data() + i);
        // Compare gives a mask of all ones or all zeros per lane; AND keeps v or 0.
        const __m256 mask = _mm256_cmp_ps(v, limit_v, _CMP_LT_OQ);
        sum = _mm256_add_ps(sum, _mm256_and_ps(mask, v));
    }
    float total = horizontal_sum(sum); // once, outside the loop
    for (; i < values.size(); ++i) {   // tail: fewer than eight left
        total += values[i] < limit ? values[i] : 0.0f;
    }
    return total;
}

/// Dispatch on what the CPU reports, not on what the build machine had.
inline float sum_below(std::span<const float> values, float limit) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? sum_below_avx2(values, limit) : sum_below_scalar(values, limit);
}
// endsnip

// snip:find
/// Many comparisons, one branch: eight lanes become eight bits, and the
/// position of the first hit is a count of trailing zeros.
[[gnu::target("avx2")]] inline std::optional<std::size_t>
find_avx2(std::span<const std::uint32_t> haystack, std::uint32_t needle) {
    const __m256i needle_v = _mm256_set1_epi32(static_cast<int>(needle));
    std::size_t i = 0;
    for (; i + 8 <= haystack.size(); i += 8) {
        const __m256i v = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(haystack.data() + i));
        const int hits = _mm256_movemask_ps(_mm256_castsi256_ps(_mm256_cmpeq_epi32(v, needle_v)));
        if (hits != 0) {
            return i + static_cast<std::size_t>(std::countr_zero(static_cast<unsigned>(hits)));
        }
    }
    for (; i < haystack.size(); ++i) {
        if (haystack[i] == needle) {
            return i;
        }
    }
    return std::nullopt;
}
// endsnip

inline std::optional<std::size_t> find_scalar(std::span<const std::uint32_t> haystack,
                                              std::uint32_t needle) {
    for (std::size_t i = 0; i < haystack.size(); ++i) {
        if (haystack[i] == needle) {
            return i;
        }
    }
    return std::nullopt;
}

inline std::optional<std::size_t> find(std::span<const std::uint32_t> haystack,
                                       std::uint32_t needle) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? find_avx2(haystack, needle) : find_scalar(haystack, needle);
}

} // namespace fund
