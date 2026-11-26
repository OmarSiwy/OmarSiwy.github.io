// Topic 8: allocation. Group objects by lifetime, and hand out handles
// instead of pointers.
#pragma once

#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <memory_resource>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "support.hpp"

namespace fund {

inline constexpr std::size_t scratch_bytes = std::size_t{64} * 1024;

constexpr char ascii_lower(char c) {
    return (c >= 'A' && c <= 'Z') ? static_cast<char>(c + ('a' - 'A')) : c;
}

// snip:arena
/// Counts the distinct words of one request, ignoring case. Every temporary
/// dies with the request, so every temporary is allocated from `scratch`.
inline std::size_t distinct_words(std::string_view request, std::pmr::memory_resource& scratch) {
    std::pmr::vector<std::pmr::string> words{&scratch};
    std::size_t at = 0;
    while (at < request.size()) {
        const std::size_t end = std::min(request.find(' ', at), request.size());
        if (end > at) {
            std::pmr::string& word = words.emplace_back(request.substr(at, end - at));
            std::transform(word.begin(), word.end(), word.begin(), ascii_lower);
        }
        at = end + 1;
    }
    std::sort(words.begin(), words.end());
    return static_cast<std::size_t>(std::unique(words.begin(), words.end()) - words.begin());
}

inline std::size_t serve(std::span<const std::string_view> requests) {
    // Scratch memory stays uninitialized: zeroing 64 KiB per call would cost more than the work.
    // NOLINTNEXTLINE(cppcoreguidelines-pro-type-member-init)
    std::array<std::byte, scratch_bytes> buffer;
    std::pmr::monotonic_buffer_resource scratch{buffer.data(), buffer.size()};
    std::size_t total = 0;
    for (const std::string_view request : requests) {
        total += distinct_words(request, scratch);
        scratch.release(); // back to the start of `buffer`: every temporary is gone
    }
    return total;
}
// endsnip

// snip:arena_views
/// The same job with 16-byte views into arena memory instead of 32-byte
/// string objects: the sort moves half as many bytes and never runs a
/// string's move constructor.
inline std::size_t distinct_words_views(std::string_view request,
                                        std::pmr::memory_resource& scratch) {
    std::pmr::vector<std::string_view> words{&scratch};
    std::size_t at = 0;
    while (at < request.size()) {
        const std::size_t end = std::min(request.find(' ', at), request.size());
        if (end > at) {
            char* lowered = static_cast<char*>(scratch.allocate(end - at, 1));
            std::transform(request.begin() + static_cast<std::ptrdiff_t>(at),
                           request.begin() + static_cast<std::ptrdiff_t>(end), lowered,
                           ascii_lower);
            words.emplace_back(lowered, end - at);
        }
        at = end + 1;
    }
    std::sort(words.begin(), words.end());
    return static_cast<std::size_t>(std::unique(words.begin(), words.end()) - words.begin());
}
// endsnip

inline std::size_t serve_views(std::span<const std::string_view> requests) {
    // Scratch memory stays uninitialized: zeroing 64 KiB per call would cost more than the work.
    // NOLINTNEXTLINE(cppcoreguidelines-pro-type-member-init)
    std::array<std::byte, scratch_bytes> buffer;
    std::pmr::monotonic_buffer_resource scratch{buffer.data(), buffer.size()};
    std::size_t total = 0;
    for (const std::string_view request : requests) {
        total += distinct_words_views(request, scratch);
        scratch.release();
    }
    return total;
}

/// The same job with the global heap.
inline std::size_t distinct_words_heap(std::string_view request) {
    std::vector<std::string> words;
    std::size_t at = 0;
    while (at < request.size()) {
        const std::size_t end = std::min(request.find(' ', at), request.size());
        if (end > at) {
            std::string& word = words.emplace_back(request.substr(at, end - at));
            std::transform(word.begin(), word.end(), word.begin(), ascii_lower);
        }
        at = end + 1;
    }
    std::sort(words.begin(), words.end());
    return static_cast<std::size_t>(std::unique(words.begin(), words.end()) - words.begin());
}

// snip:handles
/// An index plus a generation. Copyable, 8 bytes, and checkable.
struct Handle {
    std::uint32_t index;
    std::uint32_t generation;
    bool operator==(const Handle&) const = default;
};

/// The pool owns the memory. The outside world only ever holds handles.
template <typename T>
class Pool {
public:
    Handle insert(T value) {
        if (!free_.empty()) {
            const std::uint32_t index = free_.back();
            free_.pop_back();
            slots_[index].value.emplace(std::move(value));
            return {index, slots_[index].generation};
        }
        CHECK(slots_.size() < UINT32_MAX);
        slots_.push_back({0, std::optional<T>{std::move(value)}});
        return {static_cast<std::uint32_t>(slots_.size() - 1), 0};
    }

    /// A stale handle yields nullptr. Use the pointer now; never store it.
    T* get(Handle handle) {
        if (handle.index >= slots_.size() || slots_[handle.index].generation != handle.generation) {
            return nullptr;
        }
        std::optional<T>& value = slots_[handle.index].value;
        return value ? &*value : nullptr;
    }

    bool remove(Handle handle) {
        if (get(handle) == nullptr) {
            return false;
        }
        slots_[handle.index].value.reset();
        slots_[handle.index].generation += 1; // every outstanding handle to this slot is now stale
        free_.push_back(handle.index);
        return true;
    }

private:
    struct Slot {
        std::uint32_t generation;
        std::optional<T> value;
    };
    std::vector<Slot> slots_;
    std::vector<std::uint32_t> free_;
};
// endsnip

} // namespace fund
