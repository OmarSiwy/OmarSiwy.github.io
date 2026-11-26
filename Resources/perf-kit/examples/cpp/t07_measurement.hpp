// Topic 7: measurement. A benchmark harness small enough to trust.
#pragma once

#include <algorithm>
#include <chrono>
#include <cstddef>
#include <limits>
#include <type_traits>
#include <utility>

namespace fund {

// snip:bench
/// Makes the compiler treat `value` as used, so the work that produced it
/// cannot be deleted. It emits no instructions.
template <typename T>
inline void do_not_optimize(const T& value) {
    asm volatile("" : : "r,m"(value) : "memory");
}

/// Runs `work` `runs` times and returns the fastest run in nanoseconds per
/// element. Noise only ever adds time, so the minimum is the best estimate.
template <typename Work>
double bench(std::size_t elements, int runs, Work&& work) {
    double best = std::numeric_limits<double>::infinity();
    for (int run = 0; run < runs; ++run) {
        const auto start = std::chrono::steady_clock::now();
        if constexpr (std::is_void_v<std::invoke_result_t<Work&>>) {
            work();
            asm volatile("" : : : "memory"); // pretend all memory was read
        } else {
            do_not_optimize(work());
        }
        const std::chrono::duration<double, std::nano> elapsed =
            std::chrono::steady_clock::now() - start;
        best = std::min(best, elapsed.count());
    }
    return best / static_cast<double>(elements);
}
// endsnip

/// Hides a value from constant propagation: the compiler must assume the
/// empty asm statement may have changed it.
template <typename T>
inline T opaque(T value) {
    if constexpr (std::is_scalar_v<T>) {
        asm volatile("" : "+r"(value) : : "memory");
    } else {
        asm volatile("" : "+m"(value) : : "memory");
    }
    return value;
}

} // namespace fund
