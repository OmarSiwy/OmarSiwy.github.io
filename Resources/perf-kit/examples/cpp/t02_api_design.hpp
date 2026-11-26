// Topic 2: API design. One job (hex encoding) offered at three granularities.
// Each layer is built from the one below, and the caller may enter at any of them.
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <span>
#include <string>

#include "support.hpp"

namespace fund {

// snip:layers
inline constexpr char hex_digits[] = "0123456789abcdef";

/// Layer 0: the caller owns both buffers. No allocation, no I/O, no state.
inline void encode_into(std::span<const std::uint8_t> src, std::span<char> dst) {
    CHECK(dst.size() == src.size() * 2);
    for (std::size_t i = 0; i < src.size(); ++i) {
        dst[2 * i] = hex_digits[src[i] >> 4];
        dst[2 * i + 1] = hex_digits[src[i] & 0x0f];
    }
}

/// Layer 1: append to a buffer the caller reuses across calls.
inline void encode_append(std::span<const std::uint8_t> src, std::string& out) {
    const std::size_t start = out.size();
    out.resize(start + src.size() * 2);
    encode_into(src, std::span<char>(out).subspan(start));
}

/// Layer 2: convenience. One allocation per call.
[[nodiscard]] inline std::string encode(std::span<const std::uint8_t> src) {
    std::string out;
    encode_append(src, out);
    return out;
}
// endsnip

// snip:usage
/// A hot caller enters at layer 1: one buffer for the whole batch.
inline void encode_lines(std::span<const std::array<std::uint8_t, 16>> ids, std::string& out) {
    out.clear();
    out.reserve(ids.size() * 33);
    for (const auto& id : ids) {
        encode_append(id, out);
        out.push_back('\n');
    }
}
// endsnip

} // namespace fund
