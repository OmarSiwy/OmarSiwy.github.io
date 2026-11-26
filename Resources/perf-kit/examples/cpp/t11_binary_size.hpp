// Topic 11: binary size. Pay for the generic shell many times and for the
// real work once.
#pragma once

#include <cstddef>
#include <cstdint>
#include <span>

namespace fund {

// snip:shell
/// Non-template core, defined once in fundamentals.cpp.
std::uint32_t adler32(std::span<const std::byte> data) noexcept;

/// Template shell: one copy per caller type, but each copy is a single call.
template <typename Range>
std::uint32_t checksum(const Range& data) {
    return adler32(std::as_bytes(std::span{data}));
}
// endsnip

} // namespace fund
