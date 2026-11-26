// Plain test runner: every check aborts with file and line on failure.

#include <cmath>
#include <cstdio>
#include <fstream>
#include <iterator>
#include <string>
#include <string_view>
#include <vector>

#include "t01_clean_code.hpp"
#include "t02_api_design.hpp"
#include "t03_data_oriented.hpp"
#include "t04_branchless.hpp"
#include "t05_simd.hpp"
#include "t06_parallelism.hpp"
#include "t07_measurement.hpp"
#include "t08_allocation.hpp"
#include "t09_hardware_aware.hpp"
#include "t10_compiler.hpp"
#include "t11_binary_size.hpp"
#include "t12_io.hpp"
#include "t13_correctness.hpp"

using namespace fund;

static void test_clean_code() {
    const auto [boxed, flat] = make_shapes(1000, 1);
    const float expected = total_area_virtual(boxed);
    CHECK(std::fabs(total_area(flat) - expected) <= expected * 1e-5f);
    CHECK(std::fabs(total_area_switch(flat) - expected) <= expected * 1e-5f);
    CHECK(std::fabs(total_area_unfused(flat) - expected) <= expected * 1e-5f);
}

static void test_api_design() {
    const std::array<std::uint8_t, 5> bytes{0x00, 0x7f, 0x80, 0xff, 0x1a};
    CHECK(encode(bytes) == "007f80ff1a");
    std::array<char, 10> fixed{};
    encode_into(bytes, fixed);
    CHECK(std::string_view(fixed.data(), fixed.size()) == "007f80ff1a");
    std::string reused = "x";
    encode_append(bytes, reused);
    CHECK(reused == "x007f80ff1a");

    std::array<std::array<std::uint8_t, 16>, 3> ids{};
    for (auto& id : ids) id.fill(0xab);
    std::string out;
    encode_lines(ids, out);
    const std::size_t capacity = out.capacity();
    encode_lines(ids, out);
    CHECK(out.capacity() == capacity);
    CHECK(out.size() == std::size_t{3} * 33);
}

static void test_data_oriented() {
    std::vector<Particle> aos = make_particles(1000, 7);
    Particles soa;
    for (const Particle& p : aos) soa.push(p);
    integrate_aos(aos, 0.5f);
    integrate_soa(soa, 0.5f);
    for (std::size_t i = 0; i < aos.size(); ++i) {
        CHECK(aos[i].x == soa.x[i]);
        CHECK(aos[i].y == soa.y[i]);
    }
    const float last_x = soa.x.back();
    soa.kill(1);
    CHECK(soa.x.size() == 999);
    CHECK(soa.cold.size() == 999);
    CHECK(soa.x[1] == last_x);
}

static void test_branchless() {
    Rng rng{3};
    for (const std::size_t len : {0u, 1u, 2u, 7u, 64u, 1000u}) {
        std::vector<std::uint32_t> values(len);
        for (auto& v : values) v = rng.below(100);
        std::vector<std::uint32_t> a(len), b(len);
        const std::size_t kept_a = filter_below_branchy(values, 50, a);
        const std::size_t kept_b = filter_below(values, 50, b);
        CHECK(kept_a == kept_b);
        CHECK(std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(kept_a), b.begin()));
        std::vector<std::uint32_t> c(len);
        CHECK(filter_below_restrict(values.data(), len, 50, c.data()) == kept_a);
        CHECK(std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(kept_a), c.begin()));
    }
    CHECK(in_range(5, 5, 10));
    CHECK(in_range(9, 5, 10));
    CHECK(!in_range(4, 5, 10));
    CHECK(!in_range(10, 5, 10));
    CHECK(is_hex_digit('f'));
    CHECK(is_hex_digit('0'));
    CHECK(!is_hex_digit('g'));
    CHECK(pick(true, 1, 2) == 1);
    CHECK(pick(false, 1, 2) == 2);
    CHECK(round_up_to_power_of_two(17) == 32);
}

static void test_simd_and_parallelism() {
    Rng rng{5};
    for (std::size_t len = 0; len < 200; ++len) {
        // Small integers: every partial sum is exact, so order cannot matter.
        std::vector<float> values(len);
        for (auto& v : values) v = static_cast<float>(rng.below(100));
        const float expected = sum_below_scalar(values, 50.0f);
        CHECK(sum_below(values, 50.0f) == expected);
        CHECK(sum_below_select(values, 50.0f) == expected);
        CHECK(sum_below_x4(values, 50.0f) == expected);
    }
    for (const std::size_t len : {0u, 1u, 65u, 1000u, 200000u}) {
        std::vector<float> values(len);
        for (auto& v : values) v = static_cast<float>(rng.below(100));
        CHECK(sum_below_parallel(values, 50.0f, 3) == sum_below_scalar(values, 50.0f));
    }
    for (std::size_t len = 0; len < 130; ++len) {
        std::vector<std::uint32_t> haystack(len);
        for (auto& v : haystack) v = rng.below(50);
        for (const std::uint32_t needle : {0u, 7u, 49u, 99u}) {
            CHECK(find(haystack, needle) == find_scalar(haystack, needle));
        }
    }
    CHECK(count_in_slots<PaddedCounter>(2, 10000) == 20000);
    CHECK(count_in_slots<BareCounter>(2, 10000) == 20000);
    CHECK(alignof(PaddedCounter) == 64);
}

static void test_measurement() {
    const std::vector<float> values(4096, 1.0f);
    const double ns = bench(values.size(), 5, [&] { return sum_below(values, opaque(50.0f)); });
    CHECK(ns >= 0.0);
}

static void test_allocation() {
    const std::vector<std::string_view> requests{"the quick brown The fox", "", "a A a b B c",
                                                 "one"};
    std::size_t expected = 0;
    for (const std::string_view request : requests) expected += distinct_words_heap(request);
    CHECK(serve(requests) == expected);
    CHECK(serve_views(requests) == expected);
    CHECK(expected == 4 + 0 + 3 + 1);

    Pool<const char*> pool;
    const Handle a = pool.insert("a");
    const Handle b = pool.insert("b");
    CHECK(pool.remove(a));
    const Handle c = pool.insert("c"); // reuses a's slot
    CHECK(pool.get(a) == nullptr);
    CHECK(!pool.remove(a));
    CHECK(std::string_view(*pool.get(b)) == "b");
    CHECK(std::string_view(*pool.get(c)) == "c");
    CHECK(c.index == a.index);
    CHECK(c.generation != a.generation);
}

static void test_hardware_aware() {
    Rng rng{21};
    for (const std::size_t len : {0u, 1u, 2u, 3u, 15u, 16u, 17u, 100u, 1000u}) {
        std::vector<std::uint32_t> sorted(len);
        for (auto& v : sorted) v = rng.below(5000);
        std::sort(sorted.begin(), sorted.end());
        const Eytzinger tree{sorted};
        for (std::uint32_t target = 0; target < 5200; target += 7) {
            CHECK(tree.lower_bound(target) == lower_bound_sorted(sorted, target));
        }
    }
}

static void test_compiler() {
    std::vector<float> a(103), b(103), x(103), y(103);
    for (std::size_t i = 0; i < a.size(); ++i) {
        a[i] = static_cast<float>(i);
        b[i] = static_cast<float>(2 * i);
    }
    const float k = 3.0f;
    scale_add_aliased(x.data(), a.data(), b.data(), k, a.size());
    scale_add(y.data(), a.data(), b.data(), k, a.size());
    CHECK(x == y);
    CHECK(x[10] == 10.0f * 3.0f + 20.0f);

    Stats stats{1};
    const std::array<std::uint64_t, 3> values{1, 2, 3};
    stats.add_all(values);
    CHECK(stats.total == 7);
    stats.add_all_member(values);
    CHECK(stats.total == 13);
    CHECK(bucket(8191) == 1);
    CHECK(checked_get(std::array<std::uint32_t, 2>{4, 5}, 1) == 5);
}

static void test_binary_size() {
    CHECK(checksum(std::string_view("Wikipedia")) == 0x11E60398);
    CHECK(checksum(std::string("Wikipedia")) == 0x11E60398);
    CHECK(checksum(std::vector<std::uint8_t>{}) == 1);
    const std::vector<std::uint8_t> data(100000, 0xff);
    std::uint64_t a = 1, b = 0;
    for (const std::uint8_t byte : data) {
        a = (a + byte) % 65521;
        b = (b + a) % 65521;
    }
    CHECK(checksum(data) == ((b << 16) | a));
}

static std::string slurp(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    return {std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()};
}

static void test_io() {
    const std::string a = "/tmp/fundamentals-io-a.txt";
    const std::string b = "/tmp/fundamentals-io-b.txt";
    {
        std::ofstream out(a, std::ios::binary);
        write_lines_flushing(out, 1000);
    }
    write_lines_to(b.c_str(), 1000);
    const std::string left = slurp(a);
    CHECK(left == slurp(b));
    {
        std::FILE* file = std::fopen(b.c_str(), "wb");
        CHECK(file != nullptr);
        CHECK(std::setvbuf(file, nullptr, _IONBF, 0) == 0);
        CHECK(write_lines_to_chars(file, 1000));
        CHECK(std::fclose(file) == 0);
    }
    CHECK(left == slurp(b));
    CHECK(left.ends_with("999\n"));
    CHECK(std::remove(a.c_str()) == 0);
    CHECK(std::remove(b.c_str()) == 0);
}

static void test_correctness() {
    Rng rng{13};
    for (int round = 0; round < 2000; ++round) {
        std::vector<std::uint8_t> bytes(rng.below(300));
        for (auto& byte : bytes) byte = static_cast<std::uint8_t>(rng.below(256));
        check_filter(bytes);
    }
}

int main() {
    test_clean_code();
    test_api_design();
    test_data_oriented();
    test_branchless();
    test_simd_and_parallelism();
    test_measurement();
    test_allocation();
    test_hardware_aware();
    test_compiler();
    test_binary_size();
    test_io();
    test_correctness();
    std::puts("all tests passed");
    return 0;
}
