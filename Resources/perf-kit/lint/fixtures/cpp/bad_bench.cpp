// A benchmark that lets the compiler see through it. Lint fixture; never compiled.

#include <chrono>
#include <numeric>
#include <vector>

double bench(const std::vector<int>& values) {
    const auto start = std::chrono::steady_clock::now(); // expect: benchmark-without-black-box
    const int total = std::accumulate(values.begin(), values.end(), 0);
    const std::chrono::duration<double> elapsed = std::chrono::steady_clock::now() - start;
    return elapsed.count() + total * 0.0;
}
