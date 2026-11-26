// Tiny CLI used to compare binary sizes across build flags.

#include <cstdio>
#include <vector>

#include "t11_binary_size.hpp"

int main() {
    std::vector<unsigned char> input;
    unsigned char block[4096];
    for (std::size_t got = 0; (got = std::fread(block, 1, sizeof block, stdin)) > 0;) {
        input.insert(input.end(), block, block + got);
    }
    std::printf("%08x\n", fund::checksum(input));
    return 0;
}
