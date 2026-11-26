// Topic 12: I/O and system calls. Cross the kernel boundary in batches.
#pragma once

#include <charconv>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <ostream>
#include <vector>

namespace fund {

// snip:unbuffered
/// `std::endl` writes '\n' and then flushes: one `write` system call per line.
// tidy: allow-fn(endl) the "before" half of the example
inline void write_lines_flushing(std::ostream& out, std::uint32_t count) {
    for (std::uint32_t i = 0; i < count; ++i) {
        out << i << std::endl; // NOLINT(performance-avoid-endl) the "before" half
    }
}
// endsnip

// snip:buffered
/// '\n' only ends the line. The stream buffer decides when to call the kernel.
inline void write_lines(std::ostream& out, std::uint32_t count) {
    for (std::uint32_t i = 0; i < count; ++i) {
        out << i << '\n';
    }
    out.flush(); // once, and the caller can check the stream state afterwards
}

/// Give the stream a 64 KiB buffer before opening the file.
inline void write_lines_to(const char* path, std::uint32_t count) {
    std::vector<char> buffer(std::size_t{64} * 1024);
    std::ofstream out;
    out.rdbuf()->pubsetbuf(buffer.data(), static_cast<std::streamsize>(buffer.size()));
    out.open(path, std::ios::binary);
    write_lines(out, count);
}
// endsnip

// snip:to_chars
/// The same output without iostream's per-call machinery (locale, sentry,
/// virtual dispatch): format with std::to_chars into our own 64 KiB buffer.
inline bool write_lines_to_chars(std::FILE* file, std::uint32_t count) {
    CHECK(file != nullptr);
    std::vector<char> buffer(std::size_t{64} * 1024);
    char* at = buffer.data();
    char* const end = buffer.data() + buffer.size();
    bool ok = true;
    for (std::uint32_t i = 0; i < count; ++i) {
        if (end - at < 16) { // rare: one flush per 64 KiB
            ok = ok && std::fwrite(buffer.data(), 1, static_cast<std::size_t>(at - buffer.data()),
                                   file) > 0;
            at = buffer.data();
        }
        at = std::to_chars(at, end, i).ptr;
        *at++ = '\n';
    }
    ok =
        ok && std::fwrite(buffer.data(), 1, static_cast<std::size_t>(at - buffer.data()), file) > 0;
    return ok && std::fflush(file) == 0;
}
// endsnip

} // namespace fund
