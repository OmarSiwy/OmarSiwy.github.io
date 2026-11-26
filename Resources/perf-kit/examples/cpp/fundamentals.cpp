// Out-of-line definitions: the code that should exist exactly once.

#include <cstdio>
#include <cstdlib>

#include "t10_compiler.hpp"
#include "t11_binary_size.hpp"

namespace fund {

// snip:adler
std::uint32_t adler32(std::span<const std::byte> data) noexcept {
    constexpr std::uint32_t modulus = 65521;
    std::uint32_t a = 1;
    std::uint32_t b = 0;
    // 5552 is the longest run that cannot overflow 32 bits before the modulo.
    while (!data.empty()) {
        const std::span<const std::byte> block =
            data.first(data.size() < 5552 ? data.size() : 5552);
        for (const std::byte byte : block) {
            a += static_cast<std::uint32_t>(byte);
            b += a;
        }
        a %= modulus;
        b %= modulus;
        data = data.subspan(block.size());
    }
    return (b << 16) | a;
}
// endsnip

void out_of_range(std::size_t index, std::size_t size) {
    (void)std::fprintf(stderr, "index %zu out of range for size %zu\n", index, size);
    std::abort();
}

} // namespace fund
