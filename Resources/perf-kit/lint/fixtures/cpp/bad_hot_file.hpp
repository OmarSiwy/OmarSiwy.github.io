// tidy: hot-file
// Rules that only apply to files marked as hot. Lint fixture; never compiled.
#pragma once

#include <cstddef>

struct Edge { // expect: missing-size-assert, arch-sized-field, arch-sized-field
    std::size_t from;
    std::size_t to;
    float weight;
};
