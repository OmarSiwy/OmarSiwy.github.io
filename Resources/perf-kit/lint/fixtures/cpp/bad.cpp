// Every block below breaks one rule. `expect:` names the finding the linter
// must report on that line (or on the next line when it stands alone).
// This file is a lint fixture; it is never compiled.

#include <atomic>
#include <cassert>
#include <functional>
#include <immintrin.h>
#include <iostream>
#include <list>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

// expect: function-too-long, missing-assertion
int too_long(const int* input) {
    int t = 0;
    t += input[0];
    t += input[1];
    t += input[2];
    t += input[3];
    t += input[4];
    t += input[5];
    t += input[6];
    t += input[7];
    t += input[8];
    t += input[9];
    t += input[10];
    t += input[11];
    t += input[12];
    t += input[13];
    t += input[14];
    t += input[15];
    t += input[16];
    t += input[17];
    t += input[18];
    t += input[19];
    t += input[20];
    t += input[21];
    t += input[22];
    t += input[23];
    t += input[24];
    t += input[25];
    t += input[26];
    t += input[27];
    t += input[28];
    t += input[29];
    t += input[30];
    t += input[31];
    t += input[32];
    t += input[33];
    t += input[34];
    t += input[35];
    t += input[36];
    t += input[37];
    t += input[38];
    t += input[39];
    t += input[40];
    t += input[41];
    t += input[42];
    t += input[43];
    t += input[44];
    t += input[45];
    t += input[46];
    t += input[47];
    t += input[48];
    t += input[49];
    t += input[50];
    t += input[51];
    t += input[52];
    t += input[53];
    t += input[54];
    t += input[55];
    t += input[56];
    t += input[57];
    t += input[58];
    t += input[59];
    t += input[60];
    t += input[61];
    t += input[62];
    t += input[63];
    t += input[64];
    t += input[65];
    t += input[66];
    t += input[67];
    t += input[68];
    t += input[69];
    t += input[70];
    return t;
}

// expect: line-too-long
inline unsigned long_line(unsigned a, unsigned b) { return (a * b + a) * (b + a * b + a) * (b + a * b + a) * b; }

// expect: too-many-parameters
int many(int a, int b, int c, int d, int e, int f, int g) { return a + b + c + d + e + f + g; }

// expect: bool-parameters
std::size_t flags(const std::string& data, bool reverse, bool strict) {
    return data.size() + reverse + strict;
}

// expect: recursion
unsigned depth(unsigned node, const unsigned* parents) {
    return node == 0 ? 0 : 1 + depth(parents[node], parents);
}

// expect: large-generic-function
template <typename T>
unsigned long generic_body(const T* items) {
    assert(items != nullptr);
    unsigned long a = items[0];
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    a ^= a << 19;
    a ^= a >> 20;
    a ^= a << 21;
    a ^= a >> 22;
    a ^= a << 23;
    a ^= a >> 24;
    return a;
}

// expect: inline-always-large
[[gnu::always_inline]] inline unsigned long forced(unsigned long x) {
    assert(x != 0);
    unsigned long a = x;
    a ^= a << 1;
    a ^= a >> 2;
    a ^= a << 3;
    a ^= a >> 4;
    a ^= a << 5;
    a ^= a >> 6;
    a ^= a << 7;
    a ^= a >> 8;
    a ^= a << 9;
    a ^= a >> 10;
    a ^= a << 11;
    a ^= a >> 12;
    a ^= a << 13;
    a ^= a >> 14;
    a ^= a << 15;
    a ^= a >> 16;
    a ^= a << 17;
    a ^= a >> 18;
    return a;
}

// tidy: hot
float hot_dispatch(const std::vector<std::function<float()>>& shapes) { // expect: dynamic-dispatch-in-hot-path
    float total = 0.0f;
    for (const auto& area : shapes) {
        total += area(); // expect: float-reduction-single-chain
    }
    return total;
}

struct Scene {
    std::vector<std::unique_ptr<int>> boxed; // expect: boxed-elements
    std::vector<std::vector<float>> rows;    // expect: nested-growable
    std::vector<std::atomic<long>> hits;     // expect: atomic-array-unpadded
    std::list<int> queue;                    // expect: linked-list
};

// tidy: hot
unsigned hot_lookup(const unsigned* keys, unsigned count, std::shared_ptr<unsigned> shared, std::mutex& lock) { // expect: line-too-long, shared-ownership-in-hot-path, lock-in-hot-path
    std::map<unsigned, unsigned> seen; // expect: node-container-in-hot-path, allocation-in-hot-path
    unsigned total = 0;
    for (unsigned i = 0; i < count; ++i) {
        if (keys[i] > 10) { // expect: branch-in-hot-loop
            total += *shared / keys[i]; // expect: division-in-hot-loop
        }
        if (total > 1000000) throw total; // expect: branch-in-hot-loop, exception-in-hot-path
    }
    return total;
}

unsigned count_bits(unsigned long word) {
    unsigned count = 0;
    while (word != 0) {
        word &= word - 1; // expect: manual-bit-trick
        ++count;
    }
    return count;
}

std::vector<std::string> labels(unsigned count) {
    std::vector<std::string> out;
    for (unsigned i = 0; i < count; ++i) {
        out.push_back("item " + std::to_string(i)); // expect: allocation-in-loop
    }
    return out;
}

void report(const std::vector<int>& values) {
    for (int value : values) {
        std::cout << value << std::endl; // expect: print-in-loop, endl
        std::cout.flush(); // expect: print-in-loop, flush-in-loop
        std::FILE* file = fopen("/tmp/x", "r"); // expect: io-call-in-loop
        (void)file;
    }
}

void checks(int a, int b, std::atomic<int>& flag) {
    assert(a > 0 && b > 0); // expect: compound-assertion
    try {
        flag.store(1, std::memory_order_seq_cst); // expect: seqcst-unjustified
    } catch (...) {} // expect: swallowed-error
}

void spin(const std::atomic<int>& flag) {
    for (;;) { // expect: unbounded-loop
        if (flag.load(std::memory_order_relaxed) == 1) break;
    }
}

float scale(const float& factor, float value) { // expect: small-type-by-reference
    return factor * value;
}

struct Stats {
    long total_ = 0;
    void add_all(const long* values, int count) {
        for (int i = 0; i < count; ++i) {
            total_ += values[i]; // expect: member-accumulator
        }
    }
};

// expect: intrinsics-without-target
float sum8(const float* values) {
    const __m256 v = _mm256_loadu_ps(values);
    alignas(32) float lanes[8];
    _mm256_store_ps(lanes, v);
    return lanes[0] + lanes[7];
}

[[gnu::target("avx2")]] float first(const float* values) { // expect: simd-without-dispatch
    return _mm256_cvtss_f32(_mm256_loadu_ps(values));
}

struct Padded { // expect: struct-padding
    bool a;
    std::uint64_t b;
    bool c;
    std::uint32_t d;
};

struct Monster { // expect: bool-heavy-struct
    std::uint32_t health;
    bool alive;
    bool visible;
    bool hostile;
};

void silenced(int a, int b) {
    // expect: allow-without-reason
    // tidy: allow(compound-assertion)
    assert(a > 0 && b > 0);
}
