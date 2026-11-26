// Compile-only test for layout.hpp: `c++ -std=c++20 -fsyntax-only layout_test.cpp`.
// Define LAYOUT_TEST_MUST_FAIL to check that padding really stops the build.
#include "layout.hpp"

#include <atomic>
#include <cstdint>

struct Header {
    std::uint64_t id;
    std::uint32_t length;
    std::uint16_t kind;
    std::uint16_t flags;
};
PERF_ASSERT_SIZE(Header, 16);
PERF_ASSERT_NO_PADDING(Header, &Header::id, &Header::length, &Header::kind, &Header::flags);
PERF_ASSERT_PLAIN_DATA(Header);

struct alignas(64) Counter {
    std::atomic<std::uint64_t> value{0};
};
PERF_ASSERT_CACHE_ALIGNED(Counter);

PERF_PADDING_IS_AN_ERROR_BEGIN
struct Dense {
    std::uint64_t a;
    std::uint32_t b;
    std::uint32_t c;
};
PERF_ASSERT_SIZE(Dense, 16);
#ifdef LAYOUT_TEST_MUST_FAIL
struct Sparse {
    bool a;
    std::uint64_t b;
};
PERF_ASSERT_SIZE(Sparse, 16);
#endif
PERF_PADDING_IS_AN_ERROR_END

int main() { return 0; }
