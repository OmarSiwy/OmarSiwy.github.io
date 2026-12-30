# C and C++

Compiled and tested as C++20 with Clang 21 and GCC 16. The C form is C11.

The `.h` is the view without bodies: what each function does, needs and returns goes there, once. The `.cpp` or `.c` holds the bodies, with comments only for reasons the code cannot show. A private function goes at the top of its `.cpp`, in an unnamed namespace (`static` in C), with its contract directly above it. That also lets the compiler inline it.

## A complete pair

```cpp
// Readings: raw samples -> totals, kept samples and the first alarm.
#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>

namespace readings {

/// Row in the sensor table. `none` marks "no sensor" without the extra bytes of std::optional.
enum class SensorId : std::uint32_t { none = UINT32_MAX };

struct Totals {
    std::uint64_t samples = 0;

    void add(std::span<const std::uint32_t> counts);
};

/// Returns the sum of `values`, with the same bits on every CPU.
[[nodiscard]] double sum(std::span<const float> values);

/// Returns the index of the first value above `limit`.
[[nodiscard]] std::optional<std::size_t> first_above(std::span<const float> values, float limit);

/// Copies every value below `limit` to `out`, in order, and returns how many.
/// Writes up to values.size() elements. Requires out.size() >= values.size() and no overlap.
[[nodiscard]] std::size_t keep_below(std::span<const float> values, float limit, std::span<float> out);

/// Requires equal sizes and no overlap.
void scale(std::span<float> out, std::span<const float> values, float gain);

/// Returns nothing if `text` is not a decimal below UINT32_MAX.
[[nodiscard]] std::optional<SensorId> parse_id(std::string_view text);

}  // namespace readings
```

```cpp
#include "readings.hpp"

#include <cassert>
#include <charconv>

namespace readings {

namespace {

/// Elements in a block: 128 bytes of T. The compiler splits it across the registers it has.
template <typename T>
constexpr std::size_t block = 128 / sizeof(T);

}  // namespace

void Totals::add(std::span<const std::uint32_t> counts) {
    std::uint64_t total = samples;
    for (const std::uint32_t count : counts) total += count;
    samples = total;
}

double sum(std::span<const float> values) {
    double totals[block<double>] = {};
    std::size_t i = 0;
    for (; i + block<double> <= values.size(); i += block<double>) {
        for (std::size_t lane = 0; lane < block<double>; ++lane) {
            totals[lane] += static_cast<double>(values[i + lane]);
        }
    }
    double total = 0;
    for (const double partial : totals) total += partial;
    for (; i < values.size(); ++i) total += static_cast<double>(values[i]);
    return total;
}

std::optional<std::size_t> first_above(std::span<const float> values, float limit) {
    std::size_t i = 0;
    for (; i + block<float> <= values.size(); i += block<float>) {
        std::uint32_t hit = 0;
        for (std::size_t lane = 0; lane < block<float>; ++lane) hit |= values[i + lane] > limit;
        if (hit != 0) break;  // the plain loop below finds which one
    }
    for (; i < values.size(); ++i) {
        if (values[i] > limit) return i;
    }
    return std::nullopt;
}

std::size_t keep_below(std::span<const float> values, float limit, std::span<float> out) {
    assert(out.size() >= values.size());
    std::size_t kept = 0;
    for (const float value : values) {
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}

void scale(std::span<float> out, std::span<const float> values, float gain) {
    assert(out.size() == values.size());
    float* __restrict to = out.data();
    const float* from = values.data();
    for (std::size_t i = 0; i < values.size(); ++i) to[i] = from[i] * gain;
}

std::optional<SensorId> parse_id(std::string_view text) {
    std::uint32_t raw = 0;
    const char* end = text.data() + text.size();
    const auto [stop, error] = std::from_chars(text.data(), end, raw);
    if (error != std::errc{} || stop != end || raw == UINT32_MAX) return std::nullopt;
    return SensorId{raw};
}

}  // namespace readings
```

## Other forms

```cpp
#include <algorithm>
#include <array>
#include <atomic>
#include <bit>
#include <cassert>
#include <cstddef>
#include <cstdint>
#include <memory_resource>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

// Data: one array per field, narrow fields with stated ranges.
struct Parts {
    std::vector<float> x, dx;
    std::vector<std::uint16_t> hp;  // 0..=1000
};

void step(Parts& parts, float dt) {
    assert(parts.x.size() == parts.dx.size());
    float* __restrict x = parts.x.data();
    const float* dx = parts.dx.data();
    const std::size_t count = parts.x.size();
    for (std::size_t i = 0; i < count; ++i) x[i] += dx[i] * dt;
}

// Data: flags as a bitset, visited a word at a time.
std::uint64_t sum_flagged(std::span<const std::uint64_t> flags, std::span<const std::uint32_t> values) {
    std::uint64_t total = 0;
    for (std::size_t word_at = 0; word_at < flags.size(); ++word_at) {
        for (std::uint64_t left = flags[word_at]; left != 0; left &= left - 1) {
            total += values[word_at * 64 + static_cast<std::size_t>(std::countr_zero(left))];
        }
    }
    return total;
}

// Data: per-thread slots, each on its own cache line (128 covers x86-64 and AArch64).
struct alignas(128) Slot {
    std::atomic<std::uint64_t> count{0};
};
static_assert(sizeof(Slot) == 128);

// Loops: the next address is known early, so ask for it early. `rows` can be larger than the cache.
constexpr std::size_t ahead = 16;  // elements between the request and the use

using Row = std::array<double, 8>;

double polynomial(const Row& coefficients, double x) {
    double value = 0;
    for (const double c : coefficients) value = value * x + c;
    return value;
}

void price_all(std::span<const std::uint32_t> orders, std::span<const Row> rows, std::span<double> prices) {
    assert(prices.size() == orders.size());
    for (std::size_t i = 0; i < orders.size(); ++i) {
        __builtin_prefetch(&rows[orders[std::min(i + ahead, orders.size() - 1)]]);
        prices[i] = polynomial(rows[orders[i]], 0.5);
    }
}

// Without this hint Clang turns the select in a search back into a branch. GCC keeps the select.
#if defined(__clang__)
#define UNPREDICTABLE(condition) __builtin_unpredictable(condition)
#else
#define UNPREDICTABLE(condition) (condition)
#endif

// Loops: each step finds the next address, so 16 searches advance together, one step each.
void locate_group(std::span<const double> table, std::span<const double> keys, std::span<std::uint32_t> below) {
    std::ranges::fill(below, 0U);
    if (table.empty()) return;
    // Every key's answer stays within `left` entries of its `below`.
    auto left = static_cast<std::uint32_t>(table.size());
    while (left > 1) {
        const std::uint32_t half = left / 2;
        left -= half;
        for (std::size_t k = 0; k < keys.size(); ++k) {
            below[k] += UNPREDICTABLE(table[below[k] + half - 1] < keys[k]) ? half : 0;
            __builtin_prefetch(&table[below[k] + left / 2]);
        }
    }
    for (std::size_t k = 0; k < keys.size(); ++k) below[k] += table[below[k]] < keys[k];
}

/// Writes, for each key, how many entries of the sorted `table` are below it.
void locate_all(std::span<const double> table, std::span<const double> keys, std::span<std::uint32_t> below) {
    assert(table.size() <= UINT32_MAX);
    assert(below.size() == keys.size());
    for (std::size_t start = 0; start < keys.size(); start += 16) {
        const std::size_t count = std::min<std::size_t>(16, keys.size() - start);
        locate_group(table, keys.subspan(start, count), below.subspan(start, count));
    }
}

// Memory: one arena per phase, released each round.
std::size_t longest(std::span<const std::string_view> lines) {
    std::pmr::monotonic_buffer_resource arena;
    std::size_t most = 0;
    for (const std::string_view line : lines) {
        {
            std::pmr::vector<std::size_t> spaces(&arena);
            spaces.reserve(line.size());
            for (std::size_t i = 0; i < line.size(); ++i) {
                if (line[i] == ' ') spaces.push_back(i);
            }
            most = std::max(most, spaces.size());
        }
        arena.release();
    }
    return most;
}

// Branches: the rare side marked; a table for value-to-value cases.
enum class Unit : std::uint8_t { milli, one, kilo };
constexpr float factor[] = {1e-3F, 1.0F, 1e3F};
static_assert(std::size(factor) == static_cast<std::size_t>(Unit::kilo) + 1);

std::optional<Unit> unit_of(char suffix) {
    switch (suffix) {
        case 'm': return Unit::milli;
        case ' ': return Unit::one;
        case 'k': return Unit::kilo;
        [[unlikely]] default: return std::nullopt;
    }
}

int main() {
    Parts parts{{1.0F}, {2.0F}, {1000}};
    step(parts, 0.5F);
    const std::uint64_t flags[] = {0b101};
    const std::uint32_t values[] = {3, 4, 5};
    const std::string_view lines[] = {"a b", "a b c", ""};
    const std::uint32_t orders[] = {1, 0};
    const Row rows[] = {{}, {0, 0, 0, 0, 0, 0, 2, 1}};
    double prices[2];
    price_all(orders, rows, prices);
    std::vector<double> table(100), keys(37);
    for (std::size_t i = 0; i < table.size(); ++i) table[i] = static_cast<double>(i / 3);  // with repeats
    for (std::size_t i = 0; i < keys.size(); ++i) keys[i] = static_cast<double>(i) - 1.5;
    std::vector<std::uint32_t> below(keys.size());
    bool located = true;
    for (std::size_t len = 0; len <= table.size(); ++len) {
        const std::span<const double> part(table.data(), len);
        locate_all(part, keys, below);
        for (std::size_t k = 0; k < keys.size(); ++k) {
            located = located && below[k] == std::ranges::lower_bound(part, keys[k]) - part.begin();
        }
    }
    const bool ok = located && prices[0] == 2.0 && prices[1] == 0.0 && parts.x[0] == 2.0F && sum_flagged(flags, values) == 8 && longest(lines) == 2 &&
                    factor[static_cast<std::size_t>(*unit_of('k'))] == 1e3F && !unit_of('x');
    return ok ? 0 : 1;
}
```

## C

```c
#include <stddef.h>

enum { block = 128 / sizeof(double) }; /* the compiler splits it across the registers it has */

double sum(size_t count, const float values[]) {
    double totals[block] = {0};
    size_t i = 0;
    for (; i + block <= count; i += block) {
        for (size_t lane = 0; lane < block; ++lane) totals[lane] += (double)values[i + lane];
    }
    double total = 0;
    for (size_t lane = 0; lane < block; ++lane) total += totals[lane];
    for (; i < count; ++i) total += (double)values[i];
    return total;
}

void scale(size_t count, float *restrict out, const float *restrict values, float gain) {
    for (size_t i = 0; i < count; ++i) out[i] = values[i] * gain;
}
```

## Spelling

| Form | C++ (C) |
|---|---|
| Compile-time check | `static_assert(sizeof(Header) == 16);` (`_Static_assert`) |
| Assertion | `assert`, one condition each. It disappears under `NDEBUG`, so a check the release build needs is an `if` that calls a cold `[[noreturn]]` function |
| Named error | `std::expected` in C++23. In C++20, `std::optional` when there is one cause, or an enum returned next to an output parameter when there are several (the enum in C) |
| Two loops for two kinds of work | a template parameter, or an `if` around the loops |
| Value expression | `c ? a : b`, `std::min`, `std::max`, `std::clamp` |
| Unpredictable condition | `__builtin_unpredictable(c) ? a : b` on Clang; GCC needs no hint |
| Bit operations | `std::popcount`, `std::countr_zero` (`__builtin_popcountll`, `__builtin_ctzll`) |
| No overlap between arrays | `__restrict` (`restrict`) |
| Search for one value | `std::memchr` for bytes. `std::find_if` is a plain loop, so any other condition takes the block form |
| Constant table | `static constexpr` (`static const`). A `static` local with a run-time initializer is checked on every call, so build that value once and pass it in |
| Small values and views | by value: numbers, `std::span`, `std::string_view` |
| Buffered output | one buffer, `'\n'` for line ends, one flush, and a check of the stream afterwards |

`__builtin_prefetch` is the GCC and Clang spelling. MSVC has `_mm_prefetch` on x86.

A compiler may fuse `a * b + c` into one rounding on CPUs that have the instruction. Add `-ffp-contract=off` when results must match on every CPU.

## Build

- `-O3` with a named CPU, such as `-march=x86-64-v3`. GCC at `-O2` leaves some of these loops one element at a time.
- Keep `-ffast-math` off. The block form gives the speed and keeps NaN checks working.
- Warnings as errors: `-Wall -Wextra -Wconversion -Wshadow -Werror`.
- Run the tests twice: under `-O1 -fsanitize=address,undefined`, and with the exact flags you ship. When those include `-DNDEBUG`, tests need a check of their own, because `assert` is gone.

To serve newer CPUs from one binary, let the compiler build one version per CPU and choose at load time (Linux with glibc, GCC or Clang):

```cpp
#if defined(__x86_64__)
#define PER_CPU __attribute__((target_clones("default", "arch=x86-64-v3", "arch=x86-64-v4")))
#else
#define PER_CPU
#endif
PER_CPU double sum(const float* values, std::size_t count);
```
