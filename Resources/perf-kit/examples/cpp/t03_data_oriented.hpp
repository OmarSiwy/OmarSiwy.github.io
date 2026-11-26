// Topic 3: data-oriented design. Lay the data out for the loop that reads it.
#pragma once

#include <cstddef>
#include <cstdint>
#include <span>
#include <utility>
#include <vector>

#include "support.hpp"

namespace fund {

// snip:aos
/// Array of structs: 64 bytes per particle, 16 of them used by the hot loop.
struct Particle {
    float x, y;
    float vx, vy;
    std::uint8_t color[4];
    char name[28];
    std::uint64_t spawned_at;
    std::uint64_t flags;
};
static_assert(sizeof(Particle) == 64);

inline void integrate_aos(std::span<Particle> particles, float dt) {
    for (Particle& p : particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
}
// endsnip

struct ParticleInfo {
    std::uint8_t color[4];
    char name[28];
    std::uint64_t spawned_at;
    std::uint64_t flags;
};

// snip:soa
/// Struct of arrays: the hot loop streams through 16 bytes per particle.
struct Particles {
    std::vector<float> x, y;
    std::vector<float> vx, vy;
    std::vector<ParticleInfo> cold; // name, color, timestamps: rarely read

    void push(const Particle& p);
    void kill(std::size_t index);
};

// tidy: hot
inline void integrate_soa(Particles& p, float dt) {
    const std::size_t count = p.x.size();
    float* x = p.x.data(); // plain locals: nothing in the loop can change them
    float* y = p.y.data();
    const float* vx = p.vx.data();
    const float* vy = p.vy.data();
    for (std::size_t i = 0; i < count; ++i) {
        x[i] += vx[i] * dt;
    }
    for (std::size_t i = 0; i < count; ++i) {
        y[i] += vy[i] * dt;
    }
}
// endsnip

template <typename T>
void swap_remove(std::vector<T>& items, std::size_t index) {
    items[index] = std::move(items.back());
    items.pop_back();
}

// snip:existence
/// No `alive` flag and no `if` in the hot loop: a particle exists exactly
/// when it is in the arrays. Killing one moves the last one into its slot.
inline void Particles::kill(std::size_t index) {
    swap_remove(x, index);
    swap_remove(y, index);
    swap_remove(vx, index);
    swap_remove(vy, index);
    swap_remove(cold, index);
}
// endsnip

inline void Particles::push(const Particle& p) {
    x.push_back(p.x);
    y.push_back(p.y);
    vx.push_back(p.vx);
    vy.push_back(p.vy);
    ParticleInfo info{};
    for (int i = 0; i < 4; ++i) info.color[i] = p.color[i];
    for (int i = 0; i < 28; ++i) info.name[i] = p.name[i];
    info.spawned_at = p.spawned_at;
    info.flags = p.flags;
    cold.push_back(info);
}

// snip:padding
/// Declaration order is layout order.
// tidy: allow-fn(struct-padding) the "before" half of the example
struct Padded { // NOLINT(clang-analyzer-optin.performance.Padding) the "before" half
    bool a;     // 1 byte + 7 padding
    std::uint64_t b;
    bool c; // 1 byte + 3 padding
    std::uint32_t d;
};
static_assert(sizeof(Padded) == 24);

/// Largest alignment first: the same fields in 16 bytes.
struct Packed {
    std::uint64_t b;
    std::uint32_t d;
    bool a;
    bool c;
};
static_assert(sizeof(Packed) == 16);
// endsnip

inline std::vector<Particle> make_particles(std::size_t count, std::uint64_t seed) {
    Rng rng{seed};
    std::vector<Particle> particles(count);
    for (std::size_t i = 0; i < count; ++i) {
        Particle& p = particles[i];
        p.x = static_cast<float>(rng.below(1000));
        p.y = static_cast<float>(rng.below(1000));
        p.vx = static_cast<float>(rng.below(16));
        p.vy = static_cast<float>(rng.below(16));
        for (auto& c : p.color) c = 1;
        for (auto& c : p.name) c = 'p';
        p.spawned_at = i;
        p.flags = 0;
    }
    return particles;
}

} // namespace fund
