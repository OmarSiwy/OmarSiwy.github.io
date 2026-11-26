// layout.hpp: compile-time layout checks. A struct's size is part of its
// interface on a hot path; these make a change to it a compile error.
//
//   PERF_ASSERT_SIZE(Particle, 64);
//   PERF_ASSERT_NO_PADDING(Packed, &Packed::b, &Packed::d, &Packed::a, &Packed::c);
//   PERF_ASSERT_CACHE_ALIGNED(PaddedCounter);
//   PERF_ASSERT_PLAIN_DATA(ShapeData);
//
//   PERF_PADDING_IS_AN_ERROR_BEGIN
//   struct Header { std::uint64_t id; std::uint32_t length; std::uint32_t flags; };
//   PERF_PADDING_IS_AN_ERROR_END
#pragma once

#include <cstddef>
#include <type_traits>

namespace perf {

/// True when the listed members account for every byte of `T`. List all of
/// them: a forgotten member reads as padding and fails the check.
template <typename T, typename... Fields>
constexpr bool has_no_padding(Fields T::*... /*members*/) {
    return sizeof(T) == (sizeof(Fields) + ... + std::size_t{0});
}

inline constexpr std::size_t cache_line = 64;

} // namespace perf

#define PERF_ASSERT_SIZE(Type, bytes)                                                              \
    static_assert(sizeof(Type) == (bytes), #Type " changed size: update the assertion on purpose")

#define PERF_ASSERT_NO_PADDING(Type, ...)                                                          \
    static_assert(perf::has_no_padding<Type>(__VA_ARGS__),                                         \
                  #Type " has padding: reorder its fields by decreasing alignment")

#define PERF_ASSERT_CACHE_ALIGNED(Type)                                                            \
    static_assert(alignof(Type) >= perf::cache_line,                                               \
                  #Type " must start on a cache line: declare it alignas(64)");                    \
    static_assert(sizeof(Type) % perf::cache_line == 0, #Type " must end on a cache line")

/// Safe to memcpy, to keep in a flat array, and to hand to SIMD code.
#define PERF_ASSERT_PLAIN_DATA(Type)                                                               \
    static_assert(std::is_trivially_copyable_v<Type>, #Type " must be trivially copyable");        \
    static_assert(std::is_standard_layout_v<Type>, #Type " must have standard layout")

// Any padding the compiler inserts between these two lines is a compile error.
// Clang lays a struct out only when something needs its size, so put a
// PERF_ASSERT_SIZE for each struct inside the region as well.
#if defined(__clang__) || defined(__GNUC__)
#define PERF_PADDING_IS_AN_ERROR_BEGIN                                                             \
    _Pragma("GCC diagnostic push") _Pragma("GCC diagnostic error \"-Wpadded\"")
#define PERF_PADDING_IS_AN_ERROR_END _Pragma("GCC diagnostic pop")
#else
#define PERF_PADDING_IS_AN_ERROR_BEGIN
#define PERF_PADDING_IS_AN_ERROR_END
#endif
