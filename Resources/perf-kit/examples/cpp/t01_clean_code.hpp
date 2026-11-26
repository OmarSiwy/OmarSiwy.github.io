// Topic 1: clean code. The same job twice: one class per shape behind a
// vtable, then one plain struct where the kind of shape is data.
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <utility>
#include <vector>

#include "support.hpp"

namespace fund {

inline constexpr float pi = 3.14159265358979323846f;

// snip:dyn
struct Shape {
    virtual ~Shape() = default;
    [[nodiscard]] virtual float area() const = 0;
};

struct Circle final : Shape {
    float radius;
    explicit Circle(float r) : radius(r) {}
    [[nodiscard]] float area() const override { return pi * radius * radius; }
};

// Square, Rectangle and Triangle follow the same pattern.

/// One heap object and one indirect call per shape.
inline float total_area_virtual(std::span<const std::unique_ptr<Shape>> shapes) {
    float total = 0.0f;
    for (const auto& shape : shapes) {
        total += shape->area();
    }
    return total;
}
// endsnip

struct Square final : Shape {
    float side;
    explicit Square(float s) : side(s) {}
    [[nodiscard]] float area() const override { return side * side; }
};

struct Rectangle final : Shape {
    float width, height;
    Rectangle(float w, float h) : width(w), height(h) {}
    [[nodiscard]] float area() const override { return width * height; }
};

struct Triangle final : Shape {
    float base, height;
    Triangle(float b, float h) : base(b), height(h) {}
    [[nodiscard]] float area() const override { return 0.5f * base * height; }
};

// snip:table
enum class Kind : std::uint8_t { square, rectangle, triangle, circle };

/// Every shape is the same 12 bytes. The kind is data, not a type.
struct ShapeData {
    Kind kind;
    float width;
    float height; // squares and circles store their one dimension twice
};
static_assert(sizeof(ShapeData) == 12);

/// area = factor * width * height, for every kind.
inline constexpr std::array<float, 4> area_factor{1.0f, 1.0f, 0.5f, pi};

inline float total_area(std::span<const ShapeData> shapes) {
    float total = 0.0f;
    for (const ShapeData& s : shapes) {
        total += area_factor[static_cast<std::size_t>(s.kind)] * s.width * s.height;
    }
    return total;
}
// endsnip

// snip:table_unfused
/// With FMA available, Clang fuses the last multiply above into the running
/// sum, which puts a 4-cycle FMA on the loop-carried chain instead of a
/// 2-cycle add. Computing the product in its own statement keeps it off the chain.
inline float total_area_unfused(std::span<const ShapeData> shapes) {
    float total = 0.0f;
    for (const ShapeData& s : shapes) {
        const float area = area_factor[static_cast<std::size_t>(s.kind)] * s.width * s.height;
        total += area;
    }
    return total;
}
// endsnip

/// The middle step: plain data, but a branch per shape.
inline float total_area_switch(std::span<const ShapeData> shapes) {
    float total = 0.0f;
    for (const ShapeData& s : shapes) {
        CHECK(static_cast<std::size_t>(s.kind) < area_factor.size());
        switch (s.kind) {
        case Kind::square:
        case Kind::rectangle:
            total += s.width * s.height;
            break;
        case Kind::triangle:
            total += 0.5f * s.width * s.height;
            break;
        case Kind::circle:
            total += pi * s.width * s.height;
            break;
        }
    }
    return total;
}

/// Builds the same shapes in both representations.
// tidy: allow-fn(boxed-elements, allocation-in-loop) builds the pointer-per-object baseline on
// purpose
inline std::pair<std::vector<std::unique_ptr<Shape>>, std::vector<ShapeData>>
make_shapes(std::size_t count, std::uint64_t seed) {
    Rng rng{seed};
    std::vector<std::unique_ptr<Shape>> boxed;
    std::vector<ShapeData> flat;
    boxed.reserve(count);
    flat.reserve(count);
    for (std::size_t i = 0; i < count; ++i) {
        const float a = static_cast<float>(rng.below(8) + 1);
        const float b = static_cast<float>(rng.below(8) + 1);
        switch (rng.below(4)) {
        case 0:
            boxed.push_back(std::make_unique<Square>(a));
            flat.push_back({Kind::square, a, a});
            break;
        case 1:
            boxed.push_back(std::make_unique<Rectangle>(a, b));
            flat.push_back({Kind::rectangle, a, b});
            break;
        case 2:
            boxed.push_back(std::make_unique<Triangle>(a, b));
            flat.push_back({Kind::triangle, a, b});
            break;
        default:
            boxed.push_back(std::make_unique<Circle>(a));
            flat.push_back({Kind::circle, a, a});
            break;
        }
    }
    CHECK(boxed.size() == count);
    CHECK(flat.size() == count);
    return {std::move(boxed), std::move(flat)};
}

} // namespace fund
