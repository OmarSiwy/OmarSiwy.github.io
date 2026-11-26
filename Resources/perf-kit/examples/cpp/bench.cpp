// Prints one CSV line per measurement: language,topic,variant,unit,value.

// tidy: allow-file(function-too-long) a benchmark driver is one flat list of measurements
#include <cstdio>
#include <fstream>
#include <string>
#include <string_view>
#include <vector>

#include "t01_clean_code.hpp"
#include "t03_data_oriented.hpp"
#include "t04_branchless.hpp"
#include "t05_simd.hpp"
#include "t06_parallelism.hpp"
#include "t07_measurement.hpp"
#include "t08_allocation.hpp"
#include "t09_hardware_aware.hpp"
#include "t10_compiler.hpp"
#include "t12_io.hpp"

using namespace fund;

static void report(const char* topic, const char* variant, const char* unit, double value) {
    std::printf("cpp,%s,%s,%s,%.3f\n", topic, variant, unit, value);
}

/// The `count` elements of `block` that start `offset` bytes past a 4 KiB boundary.
static std::span<float> at_page_offset(std::vector<float>& block, std::size_t offset,
                                       std::size_t count) {
    const std::size_t address = reinterpret_cast<std::uintptr_t>(block.data()) % 4096;
    return std::span<float>(block).subspan(((offset + 4096 - address) % 4096) / sizeof(float),
                                           count);
}

/// Number of `write` system calls this process has made so far (Linux).
static long write_syscalls() {
    std::ifstream io("/proc/self/io");
    std::string key;
    long value = 0;
    while (io >> key >> value) {
        if (key == "syscw:") return value;
    }
    return -1;
}

// NOLINTNEXTLINE(readability-function-size) a benchmark driver is one flat list of measurements
int main() {
    Rng rng{42};

    // 1. Clean code.
    {
        const auto [boxed, flat] = make_shapes(std::size_t{1} << 16, 1);
        const std::span<const std::unique_ptr<Shape>> b = boxed;
        const std::span<const ShapeData> f = flat;
        report("01_clean_code", "virtual", "ns/shape",
               bench(f.size(), 50, [&] { return total_area_virtual(opaque(b)); }));
        report("01_clean_code", "switch", "ns/shape",
               bench(f.size(), 50, [&] { return total_area_switch(opaque(f)); }));
        report("01_clean_code", "table", "ns/shape",
               bench(f.size(), 50, [&] { return total_area(opaque(f)); }));
        report("01_clean_code", "table_leveled", "ns/shape",
               bench(f.size(), 50, [&] { return total_area_unfused(opaque(f)); }));
    }

    // 3. Data-oriented design.
    {
        std::vector<Particle> aos = make_particles(std::size_t{1} << 20, 2);
        Particles soa;
        for (const Particle& p : aos) soa.push(p);
        report("03_data_oriented", "aos", "ns/particle",
               bench(aos.size(), 20, [&] { integrate_aos(aos, opaque(0.001f)); }));
        report("03_data_oriented", "soa", "ns/particle",
               bench(aos.size(), 20, [&] { integrate_soa(soa, opaque(0.001f)); }));
    }

    // 4. Branchless.
    {
        std::vector<std::uint32_t> ints(std::size_t{1} << 16);
        for (auto& v : ints) v = rng.below(100);
        std::vector<std::uint32_t> out(ints.size());
        const std::span<const std::uint32_t> in = ints;
        // Called through opaque pointers: the kernels must not be specialized
        // for this one caller, whose buffers the compiler can see entirely.
        auto* const branchy = opaque(&filter_below_branchy);
        auto* const branchless = opaque(&filter_below);
        report("04_branchless", "branchy", "ns/element",
               bench(in.size(), 50, [&] { return branchy(in, 50u, out); }));
        report("04_branchless", "branchless", "ns/element",
               bench(in.size(), 50, [&] { return branchless(in, 50u, out); }));
        auto* const leveled = opaque(&filter_below_restrict);
        report("04_branchless", "branchless_leveled", "ns/element", bench(in.size(), 50, [&] {
                   return leveled(in.data(), in.size(), 50u, out.data());
               }));
    }

    // 5 and 6. SIMD, then instruction-level parallelism, in cache.
    {
        std::vector<float> floats(std::size_t{1} << 12);
        for (auto& v : floats) v = static_cast<float>(rng.below(100));
        const std::span<const float> in = floats;
        report("05_simd", "scalar", "ns/element",
               bench(in.size(), 200, [&] { return sum_below_scalar(opaque(in), opaque(50.0f)); }));
        report("05_simd", "scalar_select", "ns/element",
               bench(in.size(), 200, [&] { return sum_below_select(opaque(in), opaque(50.0f)); }));
        report("05_simd", "simd", "ns/element",
               bench(in.size(), 200, [&] { return sum_below(opaque(in), opaque(50.0f)); }));
        report("06_parallelism", "simd_x4", "ns/element",
               bench(in.size(), 200, [&] { return sum_below_x4(opaque(in), opaque(50.0f)); }));
    }

    // 6. Threads, out of cache.
    {
        std::vector<float> big(std::size_t{1} << 25);
        for (auto& v : big) v = static_cast<float>(rng.below(100));
        const std::span<const float> in = big;
        report("06_parallelism", "big_1_thread", "ns/element",
               bench(in.size(), 10, [&] { return sum_below_parallel(opaque(in), 50.0f, 1); }));
        report("06_parallelism", "big_2_threads", "ns/element",
               bench(in.size(), 10, [&] { return sum_below_parallel(opaque(in), 50.0f, 2); }));
    }
    {
        const std::uint64_t iterations = 20'000'000;
        report("06_parallelism", "counters_shared_line", "ns/increment", bench(iterations, 5, [&] {
                   return count_in_slots<BareCounter>(2, opaque(iterations));
               }));
        report("06_parallelism", "counters_padded", "ns/increment", bench(iterations, 5, [&] {
                   return count_in_slots<PaddedCounter>(2, opaque(iterations));
               }));
    }

    // 8. Allocation.
    {
        const std::string_view request =
            "The quick brown fox jumps over the lazy dog and THE other Dog";
        const std::vector<std::string_view> requests(10000, request);
        const std::span<const std::string_view> in = requests;
        report("08_allocation", "heap", "ns/request", bench(in.size(), 30, [&] {
                   std::size_t total = 0;
                   for (const std::string_view r : opaque(in)) total += distinct_words_heap(r);
                   return total;
               }));
        report("08_allocation", "arena", "ns/request",
               bench(in.size(), 30, [&] { return serve(opaque(in)); }));
        report("08_allocation", "arena_leveled", "ns/request",
               bench(in.size(), 30, [&] { return serve_views(opaque(in)); }));
    }

    // 9. Hardware-aware search, far out of cache.
    {
        std::vector<std::uint32_t> sorted(std::size_t{1} << 24);
        for (auto& v : sorted) v = static_cast<std::uint32_t>(rng.next_u64());
        std::sort(sorted.begin(), sorted.end());
        const Eytzinger tree{sorted};
        std::vector<std::uint32_t> queries(std::size_t{1} << 20);
        for (auto& q : queries) q = static_cast<std::uint32_t>(rng.next_u64());
        const std::span<const std::uint32_t> in = sorted;
        report("09_hardware_aware", "binary_search", "ns/query", bench(queries.size(), 5, [&] {
                   std::uint64_t acc = 0;
                   for (const std::uint32_t q : queries)
                       acc += lower_bound_sorted(opaque(in), q).value_or(0);
                   return acc;
               }));
        report("09_hardware_aware", "eytzinger", "ns/query", bench(queries.size(), 5, [&] {
                   std::uint64_t acc = 0;
                   for (const std::uint32_t q : queries) acc += tree.lower_bound(q).value_or(0);
                   return acc;
               }));
    }

    // 10. Working with the compiler.
    {
        // Fixed, distinct offsets within a 4 KiB page: where the allocator happens
        // to put these arrays changes the timing of identical machine code
        // (a load that follows a store 4 KiB-aliased with it waits for the store).
        const std::size_t count = std::size_t{1} << 12;
        std::vector<float> a_block(count + 1024), b_block(count + 1024), dst_block(count + 1024);
        const std::span<float> a = at_page_offset(a_block, 0, count);
        const std::span<float> b = at_page_offset(b_block, 1344, count);
        const std::span<float> dst = at_page_offset(dst_block, 2688, count);
        for (std::size_t i = 0; i < a.size(); ++i) a[i] = b[i] = static_cast<float>(i);
        std::vector<std::uint64_t> words(std::size_t{1} << 12, 3);
        const std::span<const std::uint64_t> w = words;
        Stats stats;
        report("10_compiler", "member_accumulator", "ns/element",
               bench(w.size(), 500, [&] { opaque(&stats)->add_all_member(opaque(w)); }));
        report("10_compiler", "local_accumulator", "ns/element",
               bench(w.size(), 500, [&] { opaque(&stats)->add_all(opaque(w)); }));
        const float k = 3.0f;
        report("10_compiler", "aliased", "ns/element", bench(a.size(), 500, [&] {
                   scale_add_aliased(opaque(dst.data()), opaque(a.data()), opaque(b.data()), k,
                                     a.size());
               }));
        report("10_compiler", "proved", "ns/element", bench(a.size(), 500, [&] {
                   scale_add(opaque(dst.data()), opaque(a.data()), opaque(b.data()), opaque(k),
                             a.size());
               }));
    }

    // 12. I/O: time and number of write system calls for one million lines.
    {
        const std::uint32_t lines = 1'000'000;
        long before = write_syscalls();
        report("12_io", "unbuffered", "ns/line", bench(lines, 3, [&] {
                   std::ofstream out("/dev/null", std::ios::binary);
                   write_lines_flushing(out, lines);
               }));
        long after = write_syscalls();
        if (before >= 0)
            report("12_io", "unbuffered", "write_syscalls/run",
                   static_cast<double>(after - before) / 3.0);
        before = write_syscalls();
        report("12_io", "buffered", "ns/line",
               bench(lines, 3, [&] { write_lines_to("/dev/null", lines); }));
        after = write_syscalls();
        if (before >= 0)
            report("12_io", "buffered", "write_syscalls/run",
                   static_cast<double>(after - before) / 3.0);
        report("12_io", "buffered_leveled", "ns/line", bench(lines, 3, [&] {
                   std::FILE* file = std::fopen("/dev/null", "wb");
                   const bool unbuffered = std::setvbuf(file, nullptr, _IONBF, 0) == 0;
                   const bool written = write_lines_to_chars(file, lines);
                   const bool closed = std::fclose(file) == 0;
                   return unbuffered && written && closed;
               }));
    }
    return 0;
}
