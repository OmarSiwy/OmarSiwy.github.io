// libFuzzer entry point:
//   clang++ -std=c++20 -g -O1 -fsanitize=fuzzer,address,undefined fuzz_filter.cpp -o fuzz_filter
//   ./fuzz_filter -max_len=4096 -max_total_time=60

#include <cstddef>
#include <cstdint>

#include "t13_correctness.hpp"

// snip:fuzz
extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t* data, std::size_t size) {
    fund::check_filter({data, size});
    return 0;
}
// endsnip
