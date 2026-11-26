# Software Fundamentals for the LLM Era: Zig, Rust and C++

As LLMs become better and better at implementation, and people use them blindly, it is more
important than ever that our software fundamentals are strong, so that we can guide the LLMs not
just in implementing functionality but in implementing it optimally: less data read and written,
and at the same time more efficient logic.

The topics below were each popularized in their own field, whether game design, compiler design or
operating-system design. Each adds a layer that the reader may not have considered before.

| # | Topic | The rule in one line |
|---|---|---|
| 1 | Clean code | Clean means the reader can see what the machine will do. |
| 2 | API design | Build an API in layers, and let the caller enter at the layer they can afford. |
| 3 | Data-oriented design | Lay data out for the loop that reads it, not for the noun it describes. |
| 4 | Branchless programming | When a branch depends on unpredictable data, turn the decision into arithmetic. |
| 5 | SIMD | When the same operation applies to every element, apply it to 8 or 16 elements per instruction. |
| 6 | Parallelism | Find the independent work, first inside one core, then across cores. |
| 7 | Measurement | A claim without a measurement is a guess; a measurement the compiler can see through is a wrong one. |
| 8 | Allocation | Allocate by lifetime, not by object. |
| 9 | Hardware-aware algorithms | Count cache misses and mispredicted branches, not comparisons. |
| 10 | Working with the compiler | Write the obvious code, then give the optimizer the facts it cannot prove. |
| 11 | Binary size | Know what every part of the binary is for, and pay for generic code once. |
| 12 | I/O and system calls | Cross the kernel boundary in batches. |
| 13 | Correctness tooling | Every fast version needs a slow version to check it against, and a machine to do the checking. |

After the thirteen topics come four sections that tie them together: a scoreboard of five
toolchains on one implementation, a reading of the assembly that explains every gap and closes
most of them, the build-time checks that enforce the rules in each language, and the skills that
teach the same rules to a model.

## How to read this article

Every claim below is backed by code that compiles, passes its tests and was timed on the same
machine. Each topic has the same four parts:

1. **The rule**, in one paragraph.
2. **The example**, in Rust, C++ and Zig side by side. All three implement the same algorithm on
   the same data, generated from the same seed.
3. **Measured**: the before and after, on five toolchains.
4. **More from the sources**: the other techniques the reading list teaches for that topic, each
   with its origin.

The code is not typed into this document. A script cuts it from the tested files and lays the three
languages out in columns, so what you read is what ran. Only lint annotations and a few attributes
(`#[must_use]`, clippy allows) are trimmed. The files, the benchmark driver and the lint tooling
come with the article as a kit.

### The five toolchains

| Column | Compiler | Back end | Notes |
|---|---|---|---|
| Zig 0.17 | Zig 0.17.1, `ReleaseFast` | LLVM 22.1.8 | Loop auto-vectorizer **off** |
| Zig 0.18 | Zig 0.18.0-dev.1124, `ReleaseFast` | LLVM 23.1.4 | Loop auto-vectorizer **on** |
| Rust | rustc 1.97.0, `opt-level = 3`, fat LTO, one codegen unit, macerator 0.6.0 | LLVM 22.1.6 | |
| C++ GCC | g++ 13.3.0, `-O3`, LTO | GCC | |
| C++ Clang | clang++ 18.1.3, `-O3`, thin LTO | LLVM 18.1.3 | Four LLVM releases older than the other LLVM columns |

The two Zig columns answer one question: what does the auto-vectorizer buy? Zig 0.17.1 ships with
LLVM's loop vectorizer switched off. The Zig project disabled it in April 2026 after
[LLVM issue 186922](https://github.com/llvm/llvm-project/issues/186922) miscompiled the Zig compiler
itself. The 0.18 development build has it on again. I confirmed both by reading the assembly: the
same probe loop contains no `ymm` instruction under 0.17.1 and 23 under 0.18.

### How the numbers were made

- **Same target for everyone.** All builds target `x86-64-v3` (AVX2 and FMA). Zig otherwise defaults
  to the build machine's CPU, and Rust and C++ default to plain x86-64, which would compare
  instruction sets, not compilers. macerator's run-time dispatch is capped at AVX2 for the same
  reason.
- **Same work for everyone.** One SplitMix64 generator, one seed and one size per benchmark in all
  three languages.
- **Fastest run wins.** Each kernel runs 3 to 2,000 times and reports its fastest run. The whole
  suite then runs five times, interleaved across toolchains, and each cell is the best of the five.
  Noise only ever adds time.
- **Nothing is visible to the optimizer.** Inputs, outputs and the functions themselves pass through
  a black box. Topic 7 shows what happens otherwise.

### What the numbers cannot tell you

- The machine is a cloud VM with two virtual cores (Intel Xeon, 2.1 GHz nominal, AVX-512 capable).
  Treat a difference under about 15% as noise. The thread and cache-miss rows are noisier still:
  between rounds they moved by up to a factor of 2.8.
- The Zig 0.18 build is a development snapshot, installed from an unofficial npm repackaging because
  ziglang.org was not reachable from the sandbox. Its numbers show the direction, not a release.
- One machine is one data point. The assembly section explains each gap, so you can predict what
  your machine will do instead of trusting mine.

### Sources I could not read in full

Two entries are videos (Mike Acton's talk, the Naughty Dog fibers talk); I used the published slides
and the GDC abstract. *Clean Code* and *Systems Performance* are books without a free edition, and
*Performance-Aware Programming* is a paid course; they are represented by their free companion
pages only. The Intel Intrinsics Guide is a lookup tool, not prose. Everything else on the list was
read end to end.

## 1. Clean code

**The rule: clean means the reader can see what the machine will do.** Small functions, clear names
and one idea per function all survive contact with performance. One rule does not: "prefer
polymorphism to `if` and `switch`". It hides the data behind a pointer and the work behind an
indirect call, and the compiler can see through neither.

**The example** is the one from
[Clean Code, Horrible Performance](https://www.computerenhance.com/p/clean-code-horrible-performance):
sum the areas of a million squares, rectangles, triangles and circles. The textbook version gives
every shape its own type and a dynamically dispatched `area`:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
pub trait Shape {
    fn area(&self) -> f32;
}

pub struct Circle {
    pub radius: f32,
}

impl Shape for Circle {
    fn area(&self) -> f32 {
        PI * self.radius * self.radius
    }
}

// Square, Rectangle and Triangle follow the same pattern.

/// One heap object and one indirect call per shape.
pub fn total_area_dyn(shapes: &[Box<dyn Shape>]) -> f32 {
    shapes.iter().map(|shape| shape.area()).sum()
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// Zig's interface idiom: a pointer to the object and a pointer to its vtable.
pub const Shape = struct {
    ptr: *const anyopaque,
    vtable: *const VTable,

    pub const VTable = struct {
        area: *const fn (ptr: *const anyopaque) f32,
    };

    pub fn area(shape: Shape) f32 {
        return shape.vtable.area(shape.ptr);
    }
};

pub const Circle = struct {
    radius: f32,

    fn area(ptr: *const anyopaque) f32 {
        const circle: *const Circle = @ptrCast(@alignCast(ptr));
        return std.math.pi * circle.radius * circle.radius;
    }

    pub fn shape(circle: *const Circle) Shape {
        return .{ .ptr = circle, .vtable = &.{ .area = area } };
    }
};

// Square, Rectangle and Triangle follow the same pattern.

/// One heap object and one indirect call per shape.
pub fn totalAreaDyn(shapes: []const Shape) f32 {
    var total: f32 = 0;
    for (shapes) |shape| total += shape.area();
    return total;
}
```

</td>
</tr>
</table>

The four formulas differ only by a constant. Once the kind is a value instead of a type, one table
replaces both the types and the branch:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Kind {
    Square,
    Rectangle,
    Triangle,
    Circle,
}

/// Every shape is the same 12 bytes. The kind is data, not a type.
#[derive(Clone, Copy, Debug)]
pub struct ShapeData {
    pub kind: Kind,
    pub width: f32,
    pub height: f32, // squares and circles store their one dimension twice
}

/// area = factor * width * height, for every kind.
const AREA_FACTOR: [f32; 4] = [1.0, 1.0, 0.5, PI];

pub fn total_area(shapes: &[ShapeData]) -> f32 {
    shapes
        .iter()
        .map(|s| AREA_FACTOR[s.kind as usize] * s.width * s.height)
        .sum()
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
pub const Kind = enum(u8) { square, rectangle, triangle, circle };

/// Every shape is the same 12 bytes. The kind is data, not a type.
pub const ShapeData = extern struct {
    kind: Kind,
    width: f32,
    height: f32, // squares and circles store their one dimension twice
};

comptime {
    assert(@sizeOf(ShapeData) == 12);
}

/// area = factor * width * height, for every kind.
const area_factor = [4]f32{ 1.0, 1.0, 0.5, std.math.pi };

pub fn totalArea(shapes: []const ShapeData) f32 {
    var total: f32 = 0;
    for (shapes) |s| total += area_factor[@backingInt(s.kind)] * s.width * s.height;
    return total;
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per shape (lower is better):

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Indirect call per shape | 7.29 | 7.83 | 6.87 | 7.83 | 7.31 |
| `switch` on the kind | 4.62 | 5.54 | 5.19 | 3.98 | 4.62 |
| Table lookup | 0.55 | 0.61 | 0.57 | 0.54 | 0.95 |

The table version is 12 to 14 times faster than the dispatched one in every language. Muratori
reports about 1.5 times for the switch and 10 times for the table; the shape of his result
reproduces on different hardware and three compilers. The one outlier, Clang at 0.95, is explained
and fixed in the assembly section.

**More from the sources**

| Technique | Source |
|---|---|
| A function is at most 70 lines and a line at most 100 columns. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| Push `if`s up and `for`s down: the parent function owns the control flow, the leaves are straight-line work. | Tiger Style |
| A hot loop is its own function taking plain values, with no `self`. The compiler can then keep everything in registers. | Tiger Style |
| Do not split a function only because it is long. Keep a critical inner loop in one piece. | [Agner Fog](https://www.agner.org/optimize/) |
| Where dispatch is needed in hot code, resolve it at compile time (templates, generics, `comptime`). | Agner Fog |
| One array per kind replaces the type hierarchy. Changing an object's kind is moving it between arrays. | [Data-Oriented Design](https://www.dataorienteddesign.com/dodbook/) |
| Number enum values densely from zero, so a `switch` can become a jump table or a lookup. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), day 23 |
| Write the obvious arithmetic. The compiler already knows the shift, `lea` and closed-form tricks. | Advent of Compiler Optimisations, days 3, 4 and 24 |
| Put units and qualifiers last in a name (`latency_ms_max`), so related names line up. | Tiger Style |

**Enforced by** `function-too-long`, `line-too-long`, `recursion` and `dynamic-dispatch-in-hot-path`
in the linter; `too_many_lines` and `cognitive_complexity` in clippy; `readability-function-size`
and `misc-no-recursion` in clang-tidy.

## 2. API design

**The rule: build an API in layers, and let the caller enter at the layer they can afford.** The
bottom layer does the work on memory the caller owns: no allocation, no I/O, no hidden state. Each
layer above adds one convenience and is written entirely in terms of the layer below. A caller in a
hurry uses the top; a caller in a hot loop uses the bottom; neither pays for the other.

An API that only offers the convenient form decides the allocation pattern for every caller,
forever. That is the usual way a fast kernel ends up slow in production.

**The example** is a hex encoder in three layers, and a batch caller that enters below the top one.
Zig makes the layering part of the signature: a function that can allocate takes an `Allocator`, so
the bottom layer visibly cannot.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
const HEX: &[u8; 16] = b"0123456789abcdef";

/// Layer 0: the caller owns both buffers. No allocation, no I/O, no state.
pub fn encode_into(src: &[u8], dst: &mut [u8]) {
    assert_eq!(dst.len(), src.len() * 2);
    for (pair, &byte) in dst.chunks_exact_mut(2).zip(src) {
        pair[0] = HEX[usize::from(byte >> 4)];
        pair[1] = HEX[usize::from(byte & 0x0f)];
    }
}

/// Layer 1: append to a buffer the caller reuses across calls.
pub fn encode_append(src: &[u8], out: &mut Vec<u8>) {
    let start = out.len();
    out.resize(start + src.len() * 2, 0);
    encode_into(src, &mut out[start..]);
}

/// Layer 2: convenience. One allocation per call.
pub fn encode(src: &[u8]) -> String {
    let mut out = Vec::with_capacity(src.len() * 2);
    encode_append(src, &mut out);
    String::from_utf8(out).expect("hex digits are ASCII")
}

/// A hot caller enters at layer 1: one buffer for the whole batch.
pub fn encode_lines(ids: &[[u8; 16]], out: &mut Vec<u8>) {
    out.clear();
    out.reserve(ids.len() * 33);
    for id in ids {
        encode_append(id, out);
        out.push(b'\n');
    }
}
```

</td>
<td valign="top">

```cpp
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

/// A hot caller enters at layer 1: one buffer for the whole batch.
inline void encode_lines(std::span<const std::array<std::uint8_t, 16>> ids, std::string& out) {
    out.clear();
    out.reserve(ids.size() * 33);
    for (const auto& id : ids) {
        encode_append(id, out);
        out.push_back('\n');
    }
}
```

</td>
<td valign="top">

```zig
const hex_digits = "0123456789abcdef";

/// Layer 0: the caller owns both buffers. No allocation, no I/O, no state.
pub fn encodeInto(src: []const u8, dst: []u8) void {
    assert(dst.len == src.len * 2);
    for (src, 0..) |byte, i| {
        dst[2 * i] = hex_digits[byte >> 4];
        dst[2 * i + 1] = hex_digits[byte & 0x0f];
    }
}

/// Layer 1: append to a list the caller reuses across calls.
pub fn encodeAppend(gpa: Allocator, src: []const u8, out: *std.ArrayList(u8)) Allocator.Error!void {
    encodeInto(src, try out.addManyAsSlice(gpa, src.len * 2));
}

/// Layer 2: convenience. One allocation per call, owned by the caller.
pub fn encode(gpa: Allocator, src: []const u8) Allocator.Error![]u8 {
    const dst = try gpa.alloc(u8, src.len * 2);
    encodeInto(src, dst);
    return dst;
}

/// A hot caller enters at layer 1: one buffer for the whole batch.
pub fn encodeLines(
    gpa: Allocator,
    ids: []const [16]u8,
    out: *std.ArrayList(u8),
) Allocator.Error!void {
    out.clearRetainingCapacity();
    try out.ensureTotalCapacity(gpa, ids.len * 33); // the only allocation
    for (ids) |*id| {
        encodeInto(id, out.addManyAsArrayAssumeCapacity(32));
        out.appendAssumeCapacity('\n');
    }
}
```

</td>
</tr>
</table>

**Measured.** This topic is checked by a test, not a stopwatch: after the first call, `encode_lines`
must leave the buffer's capacity unchanged, in all three languages. The batch path performs zero
allocations in steady state. Topic 8 puts a number on what that is worth.

**More from the sources**

| Technique | Source |
|---|---|
| Judge an API on five axes: granularity, redundancy, coupling, retention and flow control. Less coupling and more caller control are always better; the others are trade-offs. | [Designing and Evaluating Reusable Components](https://caseymuratori.com/blog_0024) |
| Write the calling code first, then the API that makes it pleasant. | same |
| Anything that reads a file is built on a function that takes bytes. A library must not own the I/O. | same |
| Make it usable before reusable. Wait for the second real use before extracting the shared part. | [Semantic Compression](https://caseymuratori.com/blog_0015) |
| On x86-64 Linux, six integer arguments travel in registers and a struct of up to 16 bytes travels in two. Pass `span`, `string_view` and small structs by value. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), day 16 |
| Replace a run of same-typed or `bool` arguments with an options struct, so a call site cannot swap them. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| Prefer the simplest return type that works: nothing, then a flag, then a value, then an optional, then an error. | Tiger Style |
| A function that allocates takes the arena as a parameter. The caller, who knows the lifetime, chooses it. | [Untangling Lifetimes](https://www.rfleury.com/p/untangling-lifetimes-the-arena-allocator) |
| Do not react to outside events one at a time. Collect them and process a batch at your own pace. | Tiger Style |

**Enforced by** `too-many-parameters`, `bool-parameters`, `small-type-by-reference` and
`global-allocator-in-library` in the linter; `too_many_arguments`, `fn_params_excessive_bools`,
`trivially_copy_pass_by_ref`, `large_types_passed_by_value` and `ptr_arg` in clippy;
`readability-function-size` and `performance-unnecessary-value-param` in clang-tidy.

## 3. Data-oriented design

**The rule: lay data out for the loop that reads it, not for the noun it describes.** A cache line
is 64 bytes, and a miss to memory costs on the order of a hundred additions. The cost of a loop is
therefore mostly the number of cache lines it pulls in. Put what a loop reads next to each other,
and move everything else out of its way.

**The example** is a particle system. The object-shaped version keeps each particle's position,
velocity, name, color and timestamps together: 64 bytes, of which the movement loop uses 16.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Array of structs: 64 bytes per particle, 16 of them used by the hot loop.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Particle {
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub color: [u8; 4],
    pub name: [u8; 28],
    pub spawned_at: u64,
    pub flags: u64,
}
const _: () = assert!(size_of::<Particle>() == 64);

pub fn integrate_aos(particles: &mut [Particle], dt: f32) {
    for p in particles {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// Array of structs: 64 bytes per particle, 16 of them used by the hot loop.
pub const Particle = extern struct {
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    color: [4]u8,
    name: [28]u8,
    spawned_at: u64,
    flags: u64,
};

comptime {
    assert(@sizeOf(Particle) == 64);
}

pub fn integrateAos(particles: []Particle, dt: f32) void {
    for (particles) |*p| {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
}
```

</td>
</tr>
</table>

The data-shaped version stores one array per field. The loop now streams through exactly the bytes
it needs, and each statement is a plain array operation that every compiler can vectorize. Zig has
the transformation in its standard library as `MultiArrayList`. Deleting a particle needs no
`alive` flag: a particle exists exactly when it is in the arrays.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Struct of arrays: the hot loop streams through 16 bytes per particle.
#[derive(Default)]
pub struct Particles {
    pub x: Vec<f32>,
    pub y: Vec<f32>,
    pub vx: Vec<f32>,
    pub vy: Vec<f32>,
    pub cold: Vec<ParticleInfo>, // name, color, timestamps: rarely read
}

pub fn integrate_soa(p: &mut Particles, dt: f32) {
    for (x, &vx) in p.x.iter_mut().zip(&p.vx) {
        *x += vx * dt;
    }
    for (y, &vy) in p.y.iter_mut().zip(&p.vy) {
        *y += vy * dt;
    }
}

impl Particles {
    /// No `alive` flag and no `if` in the hot loop: a particle exists exactly
    /// when it is in the arrays. Killing one moves the last one into its slot.
    pub fn kill(&mut self, index: usize) {
        self.x.swap_remove(index);
        self.y.swap_remove(index);
        self.vx.swap_remove(index);
        self.vy.swap_remove(index);
        self.cold.swap_remove(index);
    }
}
```

</td>
<td valign="top">

```cpp
/// Struct of arrays: the hot loop streams through 16 bytes per particle.
struct Particles {
    std::vector<float> x, y;
    std::vector<float> vx, vy;
    std::vector<ParticleInfo> cold; // name, color, timestamps: rarely read

    void push(const Particle& p);
    void kill(std::size_t index);
};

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

/// No `alive` flag and no `if` in the hot loop: a particle exists exactly
/// when it is in the arrays. Killing one moves the last one into its slot.
inline void Particles::kill(std::size_t index) {
    swap_remove(x, index);
    swap_remove(y, index);
    swap_remove(vx, index);
    swap_remove(vy, index);
    swap_remove(cold, index);
}
```

</td>
<td valign="top">

```zig
/// Struct of arrays, from the standard library: `MultiArrayList` stores
/// every field of `Particle` in its own array.
pub const Particles = std.MultiArrayList(Particle);

pub fn integrateSoa(particles: *Particles, dt: f32) void {
    const columns = particles.slice();
    for (columns.items(.x), columns.items(.vx)) |*x, vx| x.* += vx * dt;
    for (columns.items(.y), columns.items(.vy)) |*y, vy| y.* += vy * dt;
}

/// No `alive` flag and no `if` in the hot loop: a particle exists exactly
/// when it is in the arrays. Killing one moves the last one into its slot.
pub fn kill(particles: *Particles, index: usize) void {
    particles.swapRemove(index);
}
```

</td>
</tr>
</table>

Field order matters inside one struct as well. In a C-layout struct, declaration order is memory
order, and the compiler pads each field to its alignment:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Declaration order is layout order under `repr(C)`, as in C and C++.
#[repr(C)]
pub struct Padded {
    pub a: bool, // 1 byte + 7 padding
    pub b: u64,
    pub c: bool, // 1 byte + 3 padding
    pub d: u32,
}
const _: () = assert!(size_of::<Padded>() == 24);

/// Largest alignment first: the same fields in 16 bytes.
#[repr(C)]
pub struct Packed {
    pub b: u64,
    pub d: u32,
    pub a: bool,
    pub c: bool,
}
const _: () = assert!(size_of::<Packed>() == 16);
```

</td>
<td valign="top">

```cpp
/// Declaration order is layout order.
struct Padded {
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
```

</td>
<td valign="top">

```zig
/// `extern struct` has C layout: declaration order is layout order.
/// (A plain Zig `struct` has no defined layout; the compiler may reorder it.)
pub const Padded = extern struct {
    a: bool, // 1 byte + 7 padding
    b: u64,
    c: bool, // 1 byte + 3 padding
    d: u32,
};

/// Largest alignment first: the same fields in 16 bytes.
pub const Packed = extern struct {
    b: u64,
    d: u32,
    a: bool,
    c: bool,
};

comptime {
    assert(@sizeOf(Padded) == 24);
    assert(@sizeOf(Packed) == 16);
}
```

</td>
</tr>
</table>

The size assertions are the point. They turn "someone added a field and the struct no longer fits a
cache line" from a silent slowdown into a compile error.

**Measured**, in nanoseconds per particle over one million particles:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Array of structs | 2.26 | 2.29 | 2.31 | 3.93 | 2.39 |
| Struct of arrays | 0.81 | 0.55 | 0.55 | 0.54 | 0.56 |

The same arithmetic runs four times faster because it touches a quarter of the memory and
vectorizes. Zig 0.17 lands at 0.81 because its auto-vectorizer is off; an explicit `@Vector` loop
brings it to 0.54. GCC's slow array-of-structs result is its own story, told in the assembly
section.

**More from the sources**

| Technique | Source |
|---|---|
| Where there is one, there are many. Write the function for the batch, not for the item. | [Mike Acton, CppCon 2014](https://youtu.be/rX0ItVEVjHc) |
| A `bool` in a struct is one bit of information occupying part of a 512-bit line. Split the objects into one array per state instead. | Mike Acton |
| Existence-based processing: membership in an array replaces the flag and the null check. Keep a list of dirty items, not a dirty flag on every item. | [Data-Oriented Design](https://www.dataorienteddesign.com/dodbook/) |
| Use a struct of arrays when a loop reads some fields of every element. Use an array of structs when it reads every field of some elements. | Data-Oriented Design; [Algorithmica](https://en.algorithmica.org/hpc/) |
| Keep search keys in their own dense array, apart from the values. | Data-Oriented Design |
| Sort or group the data so that the branches in the loop become predictable. | Data-Oriented Design |
| Count cache lines, not reads. A 32-bit index does the job of a 64-bit pointer in half the space. | Algorithmica |
| Put the fields used together first and in the order of use; move rarely used fields to a second struct. `pahole` shows the holes. | [What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf) |
| Use the smallest integer type that fits for anything stored a million times. | [Agner Fog](https://www.agner.org/optimize/) |
| `perf mem` and data-type profiling show which struct fields actually miss. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |

**Enforced by** `linked-list`, `boxed-elements`, `nested-growable`, `node-container-in-hot-path`,
`siphash-in-hot-path`, `struct-padding`, `bool-heavy-struct`, `missing-size-assert` and
`arch-sized-field` in the linter; `linkedlist`, `vec_box`, `box_collection`, `large_enum_variant`
and `struct_excessive_bools` in clippy; the padding analyzer
(`clang-analyzer-optin.performance.Padding`) in clang-tidy; and the layout helpers in the kit
(`assert_size!`, `PERF_ASSERT_SIZE`, `layout.assertSize`).

## 4. Branchless programming

**The rule: when a branch depends on unpredictable data, turn the decision into arithmetic.** A
modern CPU guesses every branch and runs ahead. A right guess is free. A wrong one throws away 15
to 25 cycles of work. On data that is a coin flip, the guess is wrong half the time, and that
penalty becomes the whole cost of the loop.

A branch the CPU can predict is fine. Error checks, loop exits and "almost never" cases should stay
branches: they are free when predicted and keep the rare path out of the way.

**The example** copies the values below a limit out of an array of random numbers, the core of
every filter. The natural version asks a question the CPU cannot answer in advance:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
pub fn filter_below_branchy(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        if value < limit {
            out[kept] = value;
            kept += 1;
        }
    }
    kept
}
```

</td>
<td valign="top">

```cpp
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
inline std::size_t filter_below_branchy(std::span<const std::uint32_t> values, std::uint32_t limit,
                                        std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    std::size_t kept = 0;
    for (const std::uint32_t value : values) {
        if (value < limit) {
            out[kept] = value;
            kept += 1;
        }
    }
    return kept;
}
```

</td>
<td valign="top">

```zig
/// Copies the values below `limit`. On random data the `if` is a coin flip
/// the CPU cannot predict.
pub fn filterBelowBranchy(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        if (value < limit) {
            out[kept] = value;
            kept += 1;
        }
    }
    return kept;
}
```

</td>
</tr>
</table>

The branchless version does the same work for every element: it always stores, and then moves the
output cursor by zero or one. A rejected value is simply overwritten by the next store.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
pub fn filter_below(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        out[kept] = value;
        kept += usize::from(value < limit);
    }
    kept
}
```

</td>
<td valign="top">

```cpp
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
inline std::size_t filter_below(std::span<const std::uint32_t> values, std::uint32_t limit,
                                std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    std::size_t kept = 0;
    for (const std::uint32_t value : values) {
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}
```

</td>
<td valign="top">

```zig
/// Always store, then advance the cursor by 0 or 1. No branch depends on the data.
pub fn filterBelow(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    return kept;
}
```

</td>
</tr>
</table>

The same idea comes in a few standard shapes: one comparison for a range, a table instead of a
chain of comparisons, a hint that a condition is a coin flip, and the named bit operation instead
of a hand-written bit loop.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// `low <= x && x < high` with one comparison: values below `low` wrap around.
pub const fn in_range(x: u32, low: u32, high: u32) -> bool {
    x.wrapping_sub(low) < high - low
}

/// A table lookup instead of a chain of comparisons.
pub fn is_hex_digit(byte: u8) -> bool {
    const TABLE: [bool; 256] = {
        let mut table = [false; 256];
        let mut i = 0;
        while i < 256 {
            let byte = i as u8;
            table[i] = byte.is_ascii_hexdigit();
            i += 1;
        }
        table
    };
    TABLE[usize::from(byte)]
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
pub fn pick(condition: bool, a: u64, b: u64) -> u64 {
    core::hint::select_unpredictable(condition, a, b)
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
pub const fn round_up_to_power_of_two(x: u32) -> u32 {
    x.next_power_of_two()
}
```

</td>
<td valign="top">

```cpp
/// `low <= x && x < high` with one comparison: values below `low` wrap around.
constexpr bool in_range(std::uint32_t x, std::uint32_t low, std::uint32_t high) {
    return x - low < high - low;
}

/// A table lookup instead of a chain of comparisons.
inline constexpr std::array<bool, 256> hex_digit_table = [] {
    std::array<bool, 256> table{};
    for (unsigned c = 0; c < 256; ++c) {
        table[c] = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    }
    return table;
}();

constexpr bool is_hex_digit(std::uint8_t byte) {
    return hex_digit_table[byte];
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
inline std::uint64_t pick(bool condition, std::uint64_t a, std::uint64_t b) {
    return __builtin_expect_with_probability(condition, true, 0.5) ? a : b;
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
constexpr std::uint32_t round_up_to_power_of_two(std::uint32_t x) {
    return std::bit_ceil(x);
}
```

</td>
<td valign="top">

```zig
/// `low <= x and x < high` with one comparison: values below `low` wrap around.
pub fn inRange(x: u32, low: u32, high: u32) bool {
    return x -% low < high - low;
}

/// A table lookup instead of a chain of comparisons. Built at compile time.
const hex_digit_table: [256]bool = table: {
    var table: [256]bool = @splat(false);
    for (&table, 0..) |*entry, byte| entry.* = std.ascii.isHex(byte);
    break :table table;
};

pub fn isHexDigit(byte: u8) bool {
    return hex_digit_table[byte];
}

/// Tell the compiler the condition is a coin flip: it emits a conditional move.
pub fn pick(condition: bool, a: u64, b: u64) u64 {
    if (condition) {
        @branchHint(.unpredictable);
        return a;
    }
    return b;
}

/// Bit tricks have names now: use them, and the compiler picks the instruction.
pub fn roundUpToPowerOfTwo(x: u32) u32 {
    return std.math.ceilPowerOfTwoAssert(u32, x);
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per element on 65,536 random values with half of them kept:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Branch per element | 2.90 | 2.93 | 3.32 | 3.52 | 2.97 |
| Branchless | 0.26 | 0.25 | 0.37 | 0.28 | 0.24 |

Ten to twelve times faster, with the same number of source lines. Rust's 0.37 is a bounds check on
`out[kept]` that the other two languages do not perform in release builds; the assembly section
removes it.

**More from the sources**

| Technique | Source |
|---|---|
| Predication: compute both outcomes and select one. It wins when the branch is right less than roughly three times in four. | [Algorithmica: Branchless Programming](https://en.algorithmica.org/hpc/pipelining/branchless/) |
| `[[likely]]` and its relatives change where code is placed, not how the CPU predicts. Use them to move the cold path away. | Algorithmica |
| Pad a data structure so that a loop always runs the same number of steps. A constant trip count has no exit branch to miss. | Algorithmica |
| Replace a branch with a lookup, with arithmetic, or with a select. Fold several tests into one branch by comparing a whole word at once. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| Fix a branch only when the profile shows bad speculation. Without profile feedback the compiler cannot know the miss rate, and neither can you. | same |
| The classic mask tricks: sign, absolute value, minimum and maximum, power-of-two test, merging bits under a mask. Read them to learn the vocabulary; write the named intrinsic. | [Bit Twiddling Hacks](https://graphics.stanford.edu/~seander/bithacks.html) |
| One unsigned comparison checks a range. `&` and `\|` on values known to be 0 or 1 avoid the short-circuit branch. | [Agner Fog](https://www.agner.org/optimize/) |
| Hoist a test that does not change inside the loop out of it yourself. Compilers do it only at their highest optimization level. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), day 12 |
| In a validating loop, accumulate the error bits and test once after the loop. | [Designing a SIMD Algorithm from Scratch](https://mcyoung.xyz/2023/11/27/simd-base64/) |

**Enforced by** `branch-in-hot-loop`, `manual-bit-trick` and `division-in-hot-loop` in the linter;
`bool_to_int_with_if`, `manual_is_power_of_two`, `manual_rotate`, `manual_swap` and `manual_clamp`
in clippy.


## 5. SIMD: single instruction, multiple data

**The rule: when the same operation applies to every element, apply it to 8 or 16 elements per
instruction.** A vector register holds several values ("lanes") side by side, and one instruction
processes all of them. SIMD code has three recurring parts: a main loop over whole vectors, a
decision turned into a mask, and a tail for the elements that do not fill a vector.

Compilers vectorize simple loops by themselves, but not reliably: a branch in the body, a
floating-point sum, or two pointers that might overlap is enough to stop them. Explicit SIMD takes
the guesswork out.

**The example** sums every value below a limit. The scalar version has a data-dependent branch and
a floating-point accumulator, the two things auto-vectorizers handle worst:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Reference version: the sum of every value below `limit`.
pub fn sum_below_scalar(values: &[f32], limit: f32) -> f32 {
    let mut sum = 0.0;
    for &value in values {
        if value < limit {
            sum += value;
        }
    }
    sum
}
```

</td>
<td valign="top">

```cpp
/// Reference version: the sum of every value below `limit`.
inline float sum_below_scalar(std::span<const float> values, float limit) {
    float sum = 0.0f;
    for (const float value : values) {
        if (value < limit) {
            sum += value;
        }
    }
    return sum;
}
```

</td>
<td valign="top">

```zig
/// Reference version: the sum of every value below `limit`.
pub fn sumBelowScalar(values: []const f32, limit: f32) f32 {
    var sum: f32 = 0;
    for (values) |value| {
        if (value < limit) sum += value;
    }
    return sum;
}
```

</td>
</tr>
</table>

The explicit versions use each language's own tool for the job:

- **Rust, with macerator.** The function is generic over a backend `S`. `#[with_simd]` generates the
  public `sum_below(values, limit)`, which detects the CPU at run time and calls this body compiled
  for the best instruction set available: SSE4.2, AVX2, AVX-512 or NEON, from one source.
- **C++, with intrinsics.** The `target` attribute compiles one function for AVX2 while the rest of
  the program stays on the baseline, and a run-time check picks the version.
- **Zig, with `@Vector`.** Vectors are a language type, and ordinary operators work on them. The
  width comes from the compilation target.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// `S` is the backend (SSE4.2, AVX2, AVX-512, NEON, ...). `#[with_simd]`
/// generates `sum_below(values, limit)`, which detects the CPU and runs this
/// body compiled for the best backend it supports.
#[with_simd]
pub fn sum_below<S: Simd>(values: &[f32], limit: f32) -> f32 {
    let lanes = f32::lanes::<S>();
    let limit = limit.splat::<S>();
    let zero = 0.0f32.splat::<S>();
    let mut sum = zero;

    let mut chunks = values.chunks_exact(lanes);
    for chunk in &mut chunks {
        let v = Vector::<S, f32>::load(chunk);
        // Compare gives a mask; select keeps v where it is set and 0 elsewhere.
        sum += v.lt(limit).select(v, zero);
    }

    // Tail: load the leftover elements into a zero-padded vector.
    let tail = chunks.remainder();
    // SAFETY: reads exactly `tail.len()` elements, all inside `tail`.
    let v = unsafe { vload_partial::<S, f32>(tail.as_ptr(), tail.len()) };
    sum += v.lt(limit).select(v, zero);

    sum.reduce_add() // one horizontal sum, outside the loop
}
```

</td>
<td valign="top">

```cpp
/// Eight floats per instruction. `target("avx2")` compiles just this
/// function for AVX2, whatever flags the rest of the file uses.
[[gnu::target("avx2")]] inline float sum_below_avx2(std::span<const float> values, float limit) {
    const __m256 limit_v = _mm256_set1_ps(limit);
    __m256 sum = _mm256_setzero_ps();
    std::size_t i = 0;
    for (; i + 8 <= values.size(); i += 8) {
        const __m256 v = _mm256_loadu_ps(values.data() + i);
        // Compare gives a mask of all ones or all zeros per lane; AND keeps v or 0.
        const __m256 mask = _mm256_cmp_ps(v, limit_v, _CMP_LT_OQ);
        sum = _mm256_add_ps(sum, _mm256_and_ps(mask, v));
    }
    float total = horizontal_sum(sum); // once, outside the loop
    for (; i < values.size(); ++i) {   // tail: fewer than eight left
        total += values[i] < limit ? values[i] : 0.0f;
    }
    return total;
}

/// Dispatch on what the CPU reports, not on what the build machine had.
inline float sum_below(std::span<const float> values, float limit) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? sum_below_avx2(values, limit) : sum_below_scalar(values, limit);
}
```

</td>
<td valign="top">

```zig
/// 4 lanes with SSE, 8 with AVX2, 16 with AVX-512: whatever the target has.
pub const lanes = std.simd.suggestVectorLength(f32) orelse 4;
pub const Vec = @Vector(lanes, f32);

pub fn sumBelow(values: []const f32, limit: f32) f32 {
    const limit_v: Vec = @splat(limit);
    const zero: Vec = @splat(0);
    var sum = zero;

    var i: usize = 0;
    while (i + lanes <= values.len) : (i += lanes) {
        const v: Vec = values[i..][0..lanes].*;
        // The comparison gives a vector of bools; select keeps v or 0 per lane.
        sum += @select(f32, v < limit_v, v, zero);
    }

    var total = @reduce(.Add, sum); // one horizontal sum, outside the loop
    for (values[i..]) |value| { // tail: fewer than `lanes` left
        if (value < limit) total += value;
    }
    return total;
}
```

</td>
</tr>
</table>

Two macerator rules are worth knowing before you write a second kernel. Any helper that is generic
over `S` must be `#[inline(always)]`, or it is compiled without the backend's CPU features and
silently falls back to slow code. And the crate's default features include AVX-512; switch that off
if you want to cap the dispatch at AVX2.

The second classic pattern is **many comparisons, one branch**: test a whole vector at once and
branch only when something in it matched.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Many comparisons, one branch: test a whole vector, branch only on a hit.
#[with_simd]
pub fn find<S: Simd>(haystack: &[u32], needle: u32) -> Option<usize> {
    let lanes = u32::lanes::<S>();
    let needle_v = needle.splat::<S>();
    let mut base = 0;
    let mut chunks = haystack.chunks_exact(lanes);
    for chunk in &mut chunks {
        if Vector::<S, u32>::load(chunk).eq(needle_v).any() {
            break; // the hit is in this chunk: finish with a short scalar scan
        }
        base += lanes;
    }
    haystack[base..]
        .iter()
        .position(|&x| x == needle)
        .map(|i| base + i)
}
```

</td>
<td valign="top">

```cpp
/// Many comparisons, one branch: eight lanes become eight bits, and the
/// position of the first hit is a count of trailing zeros.
[[gnu::target("avx2")]] inline std::optional<std::size_t>
find_avx2(std::span<const std::uint32_t> haystack, std::uint32_t needle) {
    const __m256i needle_v = _mm256_set1_epi32(static_cast<int>(needle));
    std::size_t i = 0;
    for (; i + 8 <= haystack.size(); i += 8) {
        const __m256i v = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(haystack.data() + i));
        const int hits = _mm256_movemask_ps(_mm256_castsi256_ps(_mm256_cmpeq_epi32(v, needle_v)));
        if (hits != 0) {
            return i + static_cast<std::size_t>(std::countr_zero(static_cast<unsigned>(hits)));
        }
    }
    for (; i < haystack.size(); ++i) {
        if (haystack[i] == needle) {
            return i;
        }
    }
    return std::nullopt;
}
```

</td>
<td valign="top">

```zig
/// Many comparisons, one branch: test a whole vector, branch only on a hit.
pub fn find(haystack: []const u32, needle: u32) ?usize {
    const width = std.simd.suggestVectorLength(u32) orelse 4;
    const needle_v: @Vector(width, u32) = @splat(needle);
    var i: usize = 0;
    while (i + width <= haystack.len) : (i += width) {
        const v: @Vector(width, u32) = haystack[i..][0..width].*;
        if (std.simd.firstTrue(v == needle_v)) |lane| return i + lane;
    }
    return if (std.mem.indexOfScalar(u32, haystack[i..], needle)) |offset| i + offset else null;
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per element on 4,096 values:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Scalar, with the branch | 1.39 | 1.41 | 1.23 | 0.79 | 0.50 |
| Explicit SIMD (8 lanes) | 0.075 | 0.075 | 0.069 | 0.074 | 0.065 |

Explicit SIMD is 8 to 19 times faster, and it erases the differences between compilers: the scalar
row spreads over a factor of 2.8, the SIMD row over 15%. When you say exactly what you want, all
three languages produce the same loop.

**More from the sources**

| Technique | Source |
|---|---|
| A decision becomes a mask: compare, then blend or AND. To locate a match, turn the mask into an integer and count its trailing zeros. | [Algorithmica: SIMD](https://en.algorithmica.org/hpc/simd/) |
| Reduce to a single number once, after the loop. Inside the loop keep a vector accumulator, and use several of them (see topic 6). | Algorithmica |
| A byte shuffle is a 16-entry lookup table inside a register. It replaces small table lookups that would otherwise need a slow gather. | Algorithmica; [Designing a SIMD Algorithm from Scratch](https://mcyoung.xyz/2023/11/27/simd-base64/) |
| Tails without a scalar loop: load the last full vector again, overlapping what was already processed, or pad the input with a neutral value. | Designing a SIMD Algorithm from Scratch |
| Three things block the auto-vectorizer: an unknown trip count, possible aliasing and alignment. Ask the compiler for its vectorization report instead of guessing. | Algorithmica |
| Use the smallest element type that works. `float` has twice the lanes of `double`. | [Agner Fog](https://www.agner.org/optimize/) |
| Dispatch on CPU feature flags, never on the vendor, and keep the number of versions small: the newest set plus one that is five to ten years old. | Agner Fog |
| Do not ship a binary built for the build machine's CPU. Name a baseline and dispatch above it. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| A float sum does not auto-vectorize, because float addition is not associative. Grant permission to reorder per function, not for the whole build. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), day 21 |
| Look up the latency and throughput of an instruction before building a loop around it. | [Intel Intrinsics Guide](https://www.intel.com/content/www/us/en/docs/intrinsics-guide/index.html) |

**Enforced by** `simd-helper-not-inlined`, `simd-tail-unhandled`, `intrinsics-without-target`,
`simd-without-dispatch`, `fixed-vector-width` and `native-cpu-in-build` in the linter.

## 6. Parallelism

**The rule: find the independent work, first inside one core, then across cores.** The two levels
have the same enemy. Inside a core it is a dependency chain: an instruction that must wait for the
previous result. Across cores it is shared memory: a cache line that two cores both write.

### 6.1 Instruction-level parallelism on a single thread

A core executes several instructions at once, as long as they do not depend on each other. A sum
with one accumulator is a single chain: each addition waits for the one before it. A floating-point
add takes a few cycles to complete, yet the core could start two of them every cycle. One
accumulator leaves most of that capacity idle.

The fix is to keep several independent partial sums and combine them at the end. This is what
"unrolling" is for: not fewer loop branches, but more chains in flight.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Four accumulators: four additions in flight at once instead of one.
#[with_simd]
pub fn sum_below_x4<S: Simd>(values: &[f32], limit: f32) -> f32 {
    let lanes = f32::lanes::<S>();
    let limit_v = limit.splat::<S>();
    let zero = 0.0f32.splat::<S>();
    let mut sums = [zero; 4]; // independent dependency chains

    let mut blocks = values.chunks_exact(4 * lanes);
    for block in &mut blocks {
        for (sum, chunk) in sums.iter_mut().zip(block.chunks_exact(lanes)) {
            let v = Vector::<S, f32>::load(chunk);
            *sum += v.lt(limit_v).select(v, zero);
        }
    }

    let total = (sums[0] + sums[1]) + (sums[2] + sums[3]);
    total.reduce_add() + sum_below(blocks.remainder(), limit)
}
```

</td>
<td valign="top">

```cpp
/// Four accumulators: four additions in flight at once instead of one.
[[gnu::target("avx2")]] inline float sum_below_x4_avx2(std::span<const float> values, float limit) {
    const __m256 limit_v = _mm256_set1_ps(limit);
    __m256 sums[4] = {_mm256_setzero_ps(), _mm256_setzero_ps(), _mm256_setzero_ps(),
                      _mm256_setzero_ps()};
    std::size_t i = 0;
    for (; i + 32 <= values.size(); i += 32) {
        for (std::size_t lane = 0; lane < 4; ++lane) { // independent dependency chains
            const __m256 v = _mm256_loadu_ps(values.data() + i + 8 * lane);
            sums[lane] =
                _mm256_add_ps(sums[lane], _mm256_and_ps(_mm256_cmp_ps(v, limit_v, _CMP_LT_OQ), v));
        }
    }
    const __m256 total =
        _mm256_add_ps(_mm256_add_ps(sums[0], sums[1]), _mm256_add_ps(sums[2], sums[3]));
    return horizontal_sum(total) + sum_below_avx2(values.subspan(i), limit);
}
```

</td>
<td valign="top">

```zig
/// Four accumulators: four additions in flight at once instead of one.
pub fn sumBelowX4(values: []const f32, limit: f32) f32 {
    const limit_v: Vec = @splat(limit);
    const zero: Vec = @splat(0);
    var sums: [4]Vec = @splat(zero); // independent dependency chains

    var i: usize = 0;
    while (i + 4 * lanes <= values.len) : (i += 4 * lanes) {
        inline for (&sums, 0..) |*sum, chain| {
            const v: Vec = values[i + chain * lanes ..][0..lanes].*;
            sum.* += @select(f32, v < limit_v, v, zero);
        }
    }

    const total = (sums[0] + sums[1]) + (sums[2] + sums[3]);
    return @reduce(.Add, total) + simd.sumBelow(values[i..], limit);
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per element on 4,096 values that fit in the first-level cache:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| SIMD, one accumulator | 0.075 | 0.075 | 0.069 | 0.074 | 0.065 |
| SIMD, four accumulators | 0.043 | 0.043 | 0.049 | 0.042 | 0.037 |

The same instructions, arranged as four chains, run 1.4 to 1.8 times faster. Do not go further by
hand without measuring: topic 10 shows a case where hand-unrolling a loop the compiler had already
vectorized made it slower.

### 6.2 Threads and cores

The design that scales is the one where threads share nothing while they work. Split the input into
blocks, let each thread claim a block with one atomic operation, keep the running result in a local
variable, and publish it once at the end.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Workers claim blocks through one shared atomic cursor and keep their
/// running total private. Nothing is written to shared memory in the loop.
pub fn sum_below_parallel(values: &[f32], limit: f32, threads: usize) -> f32 {
    const BLOCK: usize = 1 << 16; // 256 KiB of f32: stays in a core's own cache
    assert!(threads > 0);
    let cursor = AtomicUsize::new(0);

    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                scope.spawn(|| {
                    let mut local = 0.0f32;
                    // Bounded: ends when the cursor passes the end of `values`.
                    loop {
                        let start = cursor.fetch_add(BLOCK, Ordering::Relaxed);
                        if start >= values.len() {
                            break local;
                        }
                        let end = values.len().min(start + BLOCK);
                        local += sum_below_x4(&values[start..end], limit);
                    }
                })
            })
            .collect();
        workers
            .into_iter()
            .map(|worker| worker.join().expect("worker panicked"))
            .sum()
    })
}
```

</td>
<td valign="top">

```cpp
/// 256 KiB of float: a block stays in the cache of the core that claimed it.
inline constexpr std::size_t block_elements = std::size_t{1} << 16;

/// One worker: claims blocks through the shared cursor, keeps its total private.
inline float sum_claimed_blocks(std::span<const float> values, float limit,
                                std::atomic<std::size_t>& cursor) {
    float local = 0.0f;
    for (;;) { // bounded: ends when the cursor passes the end of `values`
        const std::size_t start = cursor.fetch_add(block_elements, std::memory_order_relaxed);
        if (start >= values.size()) {
            return local;
        }
        const std::size_t count = std::min(block_elements, values.size() - start);
        local += sum_below_x4(values.subspan(start, count), limit);
    }
}

/// Nothing is written to shared memory inside a worker's loop: each thread
/// stores its total once, at the end.
inline float sum_below_parallel(std::span<const float> values, float limit, unsigned threads) {
    CHECK(threads > 0);
    std::atomic<std::size_t> cursor{0};
    std::vector<float> totals(threads, 0.0f);
    {
        std::vector<std::jthread> workers;
        workers.reserve(threads);
        for (float& total : totals) {
            workers.emplace_back([&total, &cursor, values, limit] {
                total = sum_claimed_blocks(values, limit, cursor);
            });
        }
    } // every jthread joins here
    return std::accumulate(totals.begin(), totals.end(), 0.0f);
}
```

</td>
<td valign="top">

```zig
const block = 1 << 16; // 256 KiB of f32: stays in a core's own cache

/// Workers claim blocks through one shared atomic cursor and keep their
/// running total private. Nothing is written to shared memory in the loop.
pub fn sumBelowParallel(
    gpa: Allocator,
    values: []const f32,
    limit: f32,
    thread_count: usize,
) !f32 {
    assert(thread_count > 0);
    var cursor: std.atomic.Value(usize) = .init(0);
    const totals = try gpa.alloc(f32, thread_count);
    defer gpa.free(totals);
    const threads = try gpa.alloc(std.Thread, thread_count);
    defer gpa.free(threads);
    {
        var spawned: usize = 0;
        defer for (threads[0..spawned]) |thread| thread.join();
        for (threads, totals) |*thread, *total| {
            thread.* = try std.Thread.spawn(.{}, worker, .{ values, limit, &cursor, total });
            spawned += 1;
        }
    }
    var sum: f32 = 0;
    for (totals) |total| sum += total;
    return sum;
}

fn worker(values: []const f32, limit: f32, cursor: *std.atomic.Value(usize), total: *f32) void {
    var local: f32 = 0;
    while (true) { // bounded: ends when the cursor passes the end of `values`
        const start = cursor.fetchAdd(block, .monotonic);
        if (start >= values.len) break;
        const end = @min(values.len, start + block);
        local += sumBelowX4(values[start..end], limit);
    }
    total.* = local; // one write per thread, after the loop
}
```

</td>
</tr>
</table>

The counter uses the weakest memory ordering (`Relaxed`, `memory_order_relaxed`, `.monotonic`) on
purpose. It only hands out block numbers; nothing else is published through it, so no stronger
guarantee is needed.

When threads really must write shared slots, the slots must not share a cache line. Two cores
writing different variables on the same line pass that line back and forth on every write. This is
false sharing, and it looks like a lock in the profile although there is none in the code.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// When threads must write shared slots, give each slot its own cache line.
#[repr(align(64))]
pub struct PaddedCounter(pub AtomicU64);
```

</td>
<td valign="top">

```cpp
/// When threads must write shared slots, give each slot its own cache line.
struct alignas(64) PaddedCounter {
    std::atomic<std::uint64_t> value{0};
};
```

</td>
<td valign="top">

```zig
/// When threads must write shared slots, give each slot its own cache line.
pub const PaddedCounter = struct {
    value: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0),
};
```

</td>
</tr>
</table>

**Measured** on two virtual cores. These rows are the noisiest in the article; read them for the
ratio, not the digits.

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| 128 MiB array, 1 thread (ns/element) | 0.184 | 0.173 | 0.358 | 0.218 | 0.168 |
| 128 MiB array, 2 threads (ns/element) | 0.088 | 0.087 | 0.116 | 0.085 | 0.085 |
| Two counters on one cache line (ns/increment) | 20.9 | 38.5 | 40.4 | 29.3 | 39.9 |
| Two counters, one line each (ns/increment) | 5.5 | 4.8 | 5.0 | 5.7 | 5.6 |

Two threads halve the time, which on two cores is all there is to win. Note also what the first row
says: the same kernel that needs 0.04 ns per element in cache needs four times as long on a 128 MiB
array. At that size the loop waits for memory, and no amount of CPU-side tuning helps. Padding the
counters makes each increment four to eight times cheaper. (Rust's 0.358 in the first row is noise
from the VM: an earlier full run measured the same binary at 0.167.)

**More from the sources**

| Technique | Source |
|---|---|
| The number of accumulators that saturates a core is the operation's latency times the number of them the core can start per cycle. | [Algorithmica](https://en.algorithmica.org/hpc/) |
| Cache misses overlap too: a core can have about ten outstanding at once, but only if the addresses do not depend on each other. Pointer chasing serializes them. | Algorithmica |
| Unroll by hand only to break a loop-carried dependency. Everything else the compiler unrolls better. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| Use relaxed ordering for counters and statistics, release and acquire for handing data to another thread, and sequential consistency almost never. | [Rust Atomics and Locks](https://marabos.nl/atomics/) |
| Prefer one `fetch_add` to a compare-and-swap loop; when you do need the loop, use the weak variant and read before you try. | Rust Atomics and Locks |
| x86 hides ordering bugs that ARM exposes. Test concurrent code on a weakly ordered machine, or under a tool that explores orderings. | Rust Atomics and Locks; [Preshing](https://preshing.com/20120612/an-introduction-to-lock-free-programming/) |
| Lock-free means that some thread always makes progress, not that the code is fast. Watch for the ABA problem whenever a compare-and-swap handles pointers. | Preshing |
| Partition first. Give data an owner and per-thread counters before reaching for a cleverer lock; for read-mostly data, use read-copy-update or a sequence lock. | [Is Parallel Programming Hard](https://www.kernel.org/pub/linux/kernel/people/paulmck/perfbook/perfbook.html) |
| Make everything a job on a fixed-size, preallocated queue, and let a waiting job yield its worker instead of blocking it. | [Parallelizing the Naughty Dog Engine](https://www.gdcvault.com/play/1022186/Parallelizing-the-Naughty-Dog-Engine) |
| Do not start a thread for work that is shorter than starting the thread, and do not run more threads than cores. | [Agner Fog](https://www.agner.org/optimize/) |
| Put a bound on every queue, so overload shows up as back-pressure instead of memory growth. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |

**Enforced by** `float-reduction-single-chain`, `atomic-array-unpadded`, `lock-in-hot-path`,
`shared-ownership-in-hot-path`, `unbounded-queue` and `seqcst-unjustified` in the linter;
`mutex_atomic`, `mutex_integer`, `rc_mutex` and `significant_drop_tightening` in clippy;
`-Wthread-safety` and the thread sanitizer for C++ (`perf_sanitize(target thread)`).

## 7. Measurement

**The rule: a performance claim without a measurement is a guess, and a measurement the compiler
can see through is a wrong one.** Every other topic in this article depends on this one. Measure
before changing anything, change one thing, and measure again.

A trustworthy micro-benchmark does three things. It hides the inputs, so the compiler cannot
specialize the code for values it sees at compile time. It uses the result, so the compiler cannot
delete the work. And it reports the fastest of many runs, because interrupts, other processes and
cold caches only ever add time. Rust and Zig have a black box in the standard library; C++ does
not, so the kit defines one with an empty inline-assembly statement.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Runs `work` `runs` times and returns the fastest run in nanoseconds per
/// element. Noise only ever adds time, so the minimum is the best estimate.
pub fn bench<R>(elements: usize, runs: u32, mut work: impl FnMut() -> R) -> f64 {
    assert!(elements > 0);
    assert!(runs > 0);
    let mut best = f64::INFINITY;
    for _ in 0..runs {
        let start = Instant::now();
        black_box(work()); // the result is "used": the call cannot be deleted
        best = best.min(start.elapsed().as_nanos() as f64);
    }
    best / elements as f64
}

/// `black_box` on the inputs stops the compiler from specializing the code
/// for values it can see at compile time.
pub fn example(values: &[f32]) -> f64 {
    bench(values.len(), 30, || {
        crate::t05_simd::sum_below(black_box(values), black_box(50.0))
    })
}
```

</td>
<td valign="top">

```cpp
/// Makes the compiler treat `value` as used, so the work that produced it
/// cannot be deleted. It emits no instructions.
template <typename T>
inline void do_not_optimize(const T& value) {
    asm volatile("" : : "r,m"(value) : "memory");
}

/// Runs `work` `runs` times and returns the fastest run in nanoseconds per
/// element. Noise only ever adds time, so the minimum is the best estimate.
template <typename Work>
double bench(std::size_t elements, int runs, Work&& work) {
    double best = std::numeric_limits<double>::infinity();
    for (int run = 0; run < runs; ++run) {
        const auto start = std::chrono::steady_clock::now();
        if constexpr (std::is_void_v<std::invoke_result_t<Work&>>) {
            work();
            asm volatile("" : : : "memory"); // pretend all memory was read
        } else {
            do_not_optimize(work());
        }
        const std::chrono::duration<double, std::nano> elapsed =
            std::chrono::steady_clock::now() - start;
        best = std::min(best, elapsed.count());
    }
    return best / static_cast<double>(elements);
}
```

</td>
<td valign="top">

```zig
/// Calls `work` with `args` `runs` times and returns the fastest run in
/// nanoseconds per element. Noise only ever adds time, so the minimum is
/// the best estimate.
pub fn bench(io: Io, elements: usize, runs: u32, comptime work: anytype, args: anytype) f64 {
    std.debug.assert(elements > 0);
    std.debug.assert(runs > 0);
    var best = std.math.inf(f64);
    for (0..runs) |_| {
        const start = Io.Timestamp.now(io, .awake);
        const result = @call(.auto, work, args);
        std.mem.doNotOptimizeAway(result); // "used": the call cannot be deleted
        const elapsed = start.durationTo(Io.Timestamp.now(io, .awake));
        best = @min(best, @as(f64, @floatFromInt(elapsed.nanoseconds)));
    }
    return best / @as(f64, @floatFromInt(elements));
}

/// Hides a value from constant propagation: after this call the compiler
/// must assume it could be anything.
pub fn hide(value: anytype) @TypeOf(value) {
    var copy = value;
    std.mem.doNotOptimizeAway(&copy);
    return copy;
}
```

</td>
</tr>
</table>

**Measured: three wrong numbers this article almost published.** Each came from a harness that
looked careful.

| What the benchmark said | What was really happening | What fixed it |
|---|---|---|
| Rust's unchecked filter ran at 0.15 ns per element, 40% faster than any other compiler. | The input was hidden but the output buffer was not. The compiler saw its length and specialized the loop for the benchmark. | Hide every argument, outputs included. The honest figure is 0.25, the same as everyone else. |
| Under Clang, the branchy and the branchless filter took the same time. | Link-time optimization inlined both kernels into the driver and rewrote them for the buffers it could see there. | Call the kernels through a function pointer the optimizer cannot follow. |
| Rust's `scale_add` took 0.10 ns per element where Clang's took 0.05, although their loops were instruction for instruction identical. | The allocator had placed the output array at the same offset within a 4 KiB page as an input. The CPU's store-to-load check compares only the low 12 address bits, so each load waited for an unrelated store. | Place the arrays at fixed, different page offsets. Both then measure 0.05. |

The third case deserves a second look, because no amount of code review would find it. The same
machine code ran at 0.053 to 0.057 ns per element with most placements and at 0.078 when two of the
arrays shared a page offset. If a result surprises you, look at the assembly before you look for an
explanation in the source.

**More from the sources**

| Technique | Source |
|---|---|
| Work in a loop: measure, find the one bottleneck, fix it, measure again. | [Algorithmica](https://en.algorithmica.org/hpc/) |
| Benchmark with the data distribution the program will see. Sorted and random inputs can differ by several times on the same code. | Algorithmica |
| For compute-bound code, count cycles and instructions with `perf stat`; pin the thread and fix the CPU frequency. A few percent of noise is normal. | Algorithmica |
| Use top-down analysis to learn which kind of problem you have (front end, bad speculation, memory, core) before choosing a fix. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| Report distributions, not single numbers, and track them in continuous integration so a regression is caught on the day it lands. | same |
| Confirm every micro-benchmark win in the real application. | same |
| Start from a method, not a tool. For every resource, check utilization, saturation and errors; then look at where threads wait off the CPU. | [Systems Performance](https://www.brendangregg.com/systems-performance-2nd-edition-book.html) |
| Set a budget per frame or per request and watch the worst case. Averages hide the spike the user feels. | [Data-Oriented Design](https://www.dataorienteddesign.com/dodbook/) |
| Sketch the design on the back of an envelope first: network, disk, memory and CPU, each by bandwidth and latency. Optimize the slowest resource first. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| A static pipeline simulator assumes perfect branch prediction and no cache misses. Use it to understand a loop, then benchmark. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), day 9 |

**Enforced by** `benchmark-without-black-box` in the linter. The rest of this topic is discipline:
no tool can check that you measured before you changed the code.

## 8. Allocation

**The rule: allocate by lifetime, not by object.** A general-purpose allocator answers a hard
question on every call: where does a block of this size fit, and who else is using the heap right
now? Most programs never needed to ask. Their objects are born and die in groups: everything for
one request, one frame, one parse. Put a group in one block of memory, hand out pieces by advancing
a pointer, and free the whole group by moving the pointer back.

That block is an **arena**. Allocation is an addition, freeing is an assignment, and "did I free
everything?" stops being a question.

**The example** handles requests. For each one it lower-cases the words, sorts them and counts the
distinct ones. Every temporary dies when the request is answered. Rust uses the `bumpalo` crate and
C++ the standard polymorphic memory resources. Zig passes the allocator as an ordinary argument, so
the function does not change at all when the caller switches strategy.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Counts the distinct words of one request, ignoring case. Every temporary
/// dies with the request, so every temporary goes into `scratch`.
pub fn distinct_words(request: &str, scratch: &Bump) -> usize {
    let mut words = BumpVec::new_in(scratch);
    for word in request.split_ascii_whitespace() {
        let lowered = scratch.alloc_str(word); // copy into the arena
        lowered.make_ascii_lowercase();
        words.push(&*lowered);
    }
    words.sort_unstable();
    words.dedup();
    words.len()
}

pub fn serve(requests: &[&str]) -> usize {
    let mut scratch = Bump::with_capacity(64 * 1024);
    let mut total = 0;
    for request in requests {
        total += distinct_words(request, &scratch);
        scratch.reset(); // one pointer move frees every temporary at once
    }
    total
}
```

</td>
<td valign="top">

```cpp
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
    std::array<std::byte, scratch_bytes> buffer;
    std::pmr::monotonic_buffer_resource scratch{buffer.data(), buffer.size()};
    std::size_t total = 0;
    for (const std::string_view request : requests) {
        total += distinct_words(request, scratch);
        scratch.release(); // back to the start of `buffer`: every temporary is gone
    }
    return total;
}
```

</td>
<td valign="top">

```zig
/// Counts the distinct words of one request, ignoring case. Every temporary
/// dies with the request, so it is allocated from `scratch` and never freed
/// one by one. The parameter name tells the caller what kind of allocator to pass.
pub fn distinctWords(scratch: Allocator, request: []const u8) Allocator.Error!usize {
    var words: std.ArrayList([]const u8) = .empty;
    var tokens = std.mem.tokenizeScalar(u8, request, ' ');
    while (tokens.next()) |word| {
        try words.append(scratch, try std.ascii.allocLowerString(scratch, word));
    }
    std.mem.sortUnstable([]const u8, words.items, {}, lessThan);
    return countDistinctSorted(words.items);
}

pub fn serve(gpa: Allocator, requests: []const []const u8) Allocator.Error!usize {
    var arena: std.heap.ArenaAllocator = .init(gpa);
    defer arena.deinit();
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWords(arena.allocator(), request);
        _ = arena.reset(.retain_capacity); // one pointer move frees every temporary
    }
    return total;
}

/// The same loop over a fixed buffer: the scratch memory is one array, and
/// resetting it is one store. Nothing here ever calls the backing allocator.
pub fn serveFixed(buffer: []u8, requests: []const []const u8) Allocator.Error!usize {
    var scratch: std.heap.FixedBufferAllocator = .init(buffer);
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWords(scratch.allocator(), request);
        scratch.reset();
    }
    return total;
}
```

</td>
</tr>
</table>

### Handles instead of pointers

Arenas and pools move or reuse memory, which makes a stored pointer dangerous. The companion
technique is to hand out a **handle**: an index into the pool plus a generation number. The pool
bumps a slot's generation when the slot is freed, so a stale handle is detected on the next lookup
instead of silently reaching a newer object.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// An index plus a generation. Copyable, 8 bytes, and checkable.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Handle {
    index: u32,
    generation: u32,
}

struct Slot<T> {
    generation: u32,
    value: Option<T>,
}

/// The pool owns the memory. The outside world only ever holds handles.
#[derive(Default)]
pub struct Pool<T> {
    slots: Vec<Slot<T>>,
    free: Vec<u32>,
}

impl<T> Pool<T> {
    pub fn insert(&mut self, value: T) -> Handle {
        if let Some(index) = self.free.pop() {
            let slot = &mut self.slots[index as usize];
            slot.value = Some(value);
            return Handle {
                index,
                generation: slot.generation,
            };
        }
        assert!(self.free.is_empty());
        let index = u32::try_from(self.slots.len()).expect("fewer than 2^32 slots");
        self.slots.push(Slot {
            generation: 0,
            value: Some(value),
        });
        Handle {
            index,
            generation: 0,
        }
    }

    /// A stale handle yields `None`. It can never reach a newer object.
    pub fn get(&self, handle: Handle) -> Option<&T> {
        let slot = self.slots.get(handle.index as usize)?;
        if slot.generation != handle.generation {
            return None;
        }
        slot.value.as_ref()
    }

    pub fn remove(&mut self, handle: Handle) -> Option<T> {
        let slot = self.slots.get_mut(handle.index as usize)?;
        if slot.generation != handle.generation {
            return None;
        }
        let value = slot.value.take()?;
        slot.generation += 1; // every outstanding handle to this slot is now stale
        self.free.push(handle.index);
        Some(value)
    }
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// An index plus a generation. Copyable, 8 bytes, and checkable.
pub const Handle = struct {
    index: u32,
    generation: u32,
};

/// The pool owns the memory. The outside world only ever holds handles.
pub fn Pool(comptime T: type) type {
    return struct {
        slots: std.ArrayList(Slot) = .empty,
        free: std.ArrayList(u32) = .empty,

        const Slot = struct { generation: u32, value: ?T };
        const Self = @This();

        pub fn deinit(pool: *Self, gpa: Allocator) void {
            pool.slots.deinit(gpa);
            pool.free.deinit(gpa);
        }

        pub fn insert(pool: *Self, gpa: Allocator, value: T) Allocator.Error!Handle {
            if (pool.free.pop()) |index| {
                const slot = &pool.slots.items[index];
                slot.value = value;
                return .{ .index = index, .generation = slot.generation };
            }
            // Reserve the free-list entry now, so `remove` can never fail.
            try pool.free.ensureTotalCapacity(gpa, pool.slots.items.len + 1);
            try pool.slots.append(gpa, .{ .generation = 0, .value = value });
            return .{ .index = @intCast(pool.slots.items.len - 1), .generation = 0 };
        }

        /// A stale handle yields null. Use the pointer now; never store it.
        pub fn get(pool: *Self, handle: Handle) ?*T {
            if (handle.index >= pool.slots.items.len) return null;
            const slot = &pool.slots.items[handle.index];
            if (slot.generation != handle.generation) return null;
            return if (slot.value) |*value| value else null;
        }

        pub fn remove(pool: *Self, handle: Handle) ?T {
            const value = (pool.get(handle) orelse return null).*;
            const slot = &pool.slots.items[handle.index];
            slot.value = null;
            slot.generation += 1; // every outstanding handle to this slot is now stale
            pool.free.appendAssumeCapacity(handle.index);
            return value;
        }
    };
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per request of thirteen words:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| One heap allocation per word | 684 | 675 | 384 | 678 | 763 |
| Arena, reset per request | 616 | 617 | 203 | 519 | 560 |
| Zig: fixed buffer instead of a growing arena | 528 | 529 | | | |

The arena pays off in every language, but unevenly: 1.9 times in Rust, 1.3 in C++, 1.1 in Zig. That
spread is the interesting result. The allocator was the largest cost only in Rust; in C++ and Zig
something else dominated. The assembly section finds what, and brings Zig to 168 and C++ to 228.

**More from the sources**

| Technique | Source |
|---|---|
| Think in lifetimes, not objects. An arena offers push, pop back to a saved position, and clear; most code needs nothing more. | [Untangling Lifetimes: The Arena Allocator](https://www.rfleury.com/p/untangling-lifetimes-the-arena-allocator) |
| Keep a per-thread scratch arena for temporaries, and pass the arena for results as a parameter, so the two lifetimes cannot be confused. | same |
| Reserve a very large range of address space for an arena and commit pages as it grows. Pointers into it then never move. | same |
| Choose the allocator from what you know: size and lifetime both known, one known, or neither. Linear, stack, pool, free-list and buddy allocators cover the cases. | [Memory Allocation Strategies](https://www.gingerbill.org/series/memory-allocation-strategies/) |
| A pool of fixed-size blocks keeps its free list inside the free blocks themselves: no extra memory, constant-time allocate and free. | same |
| Each subsystem owns its arrays and gives out handles. Turn a handle into a pointer only at the point of use, and never store that pointer. | [Handles are the better pointers](https://floooh.github.io/2018/06/17/handles-vs-pointers.html) |
| Allocate everything at start-up and nothing afterwards. The memory limit becomes a design decision instead of a production incident. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| When the final size is known, reserve it once. Growing a vector one element at a time reallocates repeatedly. | [Agner Fog](https://www.agner.org/optimize/) |
| For large working sets, huge pages cut the misses in the address-translation cache. For latency, touch and lock the memory up front. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |

**Enforced by** `allocation-in-hot-path`, `allocation-in-loop` and `missing-reserve` in the linter;
`redundant_clone`, `unnecessary_to_owned`, `needless_collect`, `format_push_string`,
`vec_init_then_push` and `reserve_after_initialization` in clippy;
`performance-inefficient-vector-operation` and `performance-unnecessary-copy-initialization` in
clang-tidy.

## 9. Hardware-aware algorithms

**The rule: count cache misses and mispredicted branches, not comparisons.** Textbook complexity
counts operations as if each cost the same. On real hardware, one access to memory that is not in
cache costs as much as a few hundred additions, and a mispredicted branch as much as twenty. Two
algorithms with the same big-O can differ by an order of magnitude, and the one with more
instructions often wins.

**The example** is the most familiar algorithm there is: binary search in a sorted array. On a
large array it is close to a worst case for the hardware. Every probe lands on a different, cold
cache line, and every comparison is a coin flip for the branch predictor.

The fix keeps the algorithm and changes the layout. Store the same values in breadth-first order
(the Eytzinger layout): the root at slot 1, the children of slot `k` at `2k` and `2k + 1`. Three
things follow. The top levels of the tree sit together in a few cache lines that are always hot.
The descent becomes arithmetic on `k`, with no branch. And the address needed four levels from now
is computable, so it can be requested ahead of time.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
pub struct Eytzinger {
    slots: Vec<u32>,
}

impl Eytzinger {
    pub fn new(sorted: &[u32]) -> Self {
        assert!(sorted.is_sorted());
        let mut slots = vec![0; sorted.len() + 1];
        let mut next = 0;
        fill(&mut slots, sorted, &mut next, 1);
        assert_eq!(next, sorted.len());
        Self { slots }
    }

    /// The smallest stored value that is `>= target`.
    pub fn lower_bound(&self, target: u32) -> Option<u32> {
        let slots = &self.slots[..];
        let mut k = 1;
        while k < slots.len() {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            prefetch(slots, 16 * k);
            k = 2 * k + usize::from(slots[k] < target); // no branch to mispredict
        }
        k >>= k.trailing_ones() + 1; // undo the final run of right turns
        (k != 0).then(|| slots[k])
    }
}

/// In-order walk of the implicit tree.
fn fill(slots: &mut [u32], sorted: &[u32], next: &mut usize, k: usize) {
    if k < slots.len() {
        fill(slots, sorted, next, 2 * k);
        slots[k] = sorted[*next];
        *next += 1;
        fill(slots, sorted, next, 2 * k + 1);
    }
}

#[inline(always)]
fn prefetch(slots: &[u32], index: usize) {
    #[cfg(target_arch = "x86_64")]
    {
        use core::arch::x86_64::{_MM_HINT_T0, _mm_prefetch};
        // SAFETY: a prefetch never faults, and wrapping_add keeps the pointer
        // arithmetic defined even when the index is past the end.
        unsafe { _mm_prefetch::<_MM_HINT_T0>(slots.as_ptr().wrapping_add(index).cast()) };
    }
    #[cfg(not(target_arch = "x86_64"))]
    let _ = (slots, index);
}
```

</td>
<td valign="top">

```cpp
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
class Eytzinger {
public:
    explicit Eytzinger(std::span<const std::uint32_t> sorted) : slots_(sorted.size() + 1) {
        CHECK(std::is_sorted(sorted.begin(), sorted.end()));
        std::size_t next = 0;
        fill(sorted, next, 1);
        CHECK(next == sorted.size());
    }

    /// The smallest stored value that is >= target.
    [[nodiscard]] std::optional<std::uint32_t> lower_bound(std::uint32_t target) const {
        const std::uint32_t* slots = slots_.data();
        const std::size_t count = slots_.size();
        std::size_t k = 1;
        while (k < count) {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            // Integer arithmetic on purpose: the address may lie past the array,
            // where pointer arithmetic would be undefined. A prefetch never faults.
            const std::uintptr_t ahead = reinterpret_cast<std::uintptr_t>(slots) + 64 * k;
            __builtin_prefetch(reinterpret_cast<const void*>(ahead));
            k = 2 * k + static_cast<std::size_t>(slots[k] < target); // no branch to mispredict
        }
        k >>= std::countr_one(k) + 1; // undo the final run of right turns
        return k != 0 ? std::optional{slots[k]} : std::nullopt;
    }

private:
    /// In-order walk of the implicit tree.
    void fill(std::span<const std::uint32_t> sorted, std::size_t& next, std::size_t k) {
        if (k < slots_.size()) {
            fill(sorted, next, 2 * k);
            slots_[k] = sorted[next++];
            fill(sorted, next, 2 * k + 1);
        }
    }

    std::vector<std::uint32_t> slots_;
};
```

</td>
<td valign="top">

```zig
/// Sorted values stored in breadth-first (Eytzinger) order: the root is slot
/// 1 and the children of slot k are 2k and 2k + 1. Slot 0 is unused. The top
/// levels of the tree share a few cache lines, and they stay hot.
pub const Eytzinger = struct {
    slots: []u32,

    pub fn init(gpa: Allocator, sorted: []const u32) Allocator.Error!Eytzinger {
        assert(std.sort.isSorted(u32, sorted, {}, std.sort.asc(u32)));
        const slots = try gpa.alloc(u32, sorted.len + 1);
        slots[0] = 0;
        var next: usize = 0;
        fill(slots, sorted, &next, 1);
        assert(next == sorted.len);
        return .{ .slots = slots };
    }

    pub fn deinit(tree: Eytzinger, gpa: Allocator) void {
        gpa.free(tree.slots);
    }

    /// The smallest stored value that is >= target.
    pub fn lowerBound(tree: Eytzinger, target: u32) ?u32 {
        const slots = tree.slots;
        var k: usize = 1;
        while (k < slots.len) {
            // The 16 great-great-grandchildren of k sit next to each other.
            // Ask for them now, four levels before they are needed.
            const ahead: [*]const u8 = @ptrFromInt(@intFromPtr(slots.ptr) +% 64 * k);
            @prefetch(ahead, .{ .rw = .read, .locality = 3, .cache = .data });
            k = 2 * k + @intFromBool(slots[k] < target); // no branch to mispredict
        }
        k >>= @intCast(@ctz(~k) + 1); // undo the final run of right turns
        return if (k != 0) slots[k] else null;
    }

    /// In-order walk of the implicit tree.
    fn fill(slots: []u32, sorted: []const u32, next: *usize, k: usize) void {
        if (k < slots.len) {
            fill(slots, sorted, next, 2 * k);
            slots[k] = sorted[next.*];
            next.* += 1;
            fill(slots, sorted, next, 2 * k + 1);
        }
    }
};
```

</td>
</tr>
</table>

The loop always runs to the bottom of the tree, so `k` ends one step past the answer. Its binary
digits record the path: a 1 for every right turn. Shifting away the trailing ones and one more bit
walks back up to the last left turn, which is the answer.

**Measured**, in nanoseconds per lookup: one million random lookups in 16.7 million sorted integers
(64 MiB, far larger than the cache):

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Standard library binary search | 471 | 473 | 451 | 491 | 428 |
| Eytzinger layout, branchless, with prefetch | 141 | 138 | 170 | 155 | 130 |

About three times faster, with the same number of comparisons and the same memory. Nothing here is
specific to a language or a compiler; all five columns move together, because the time is spent
waiting for memory, not executing instructions.

**More from the sources**

| Technique | Source |
|---|---|
| Go one step further than Eytzinger: store 16 keys per node, one cache line, and compare them all at once with SIMD. The tree gets four times shallower. | [Algorithms for Modern Hardware](https://en.algorithmica.org/hpc/) |
| Software prefetch only helps when the future address is known early. Following pointers gives the CPU nothing to work ahead on. | same |
| Avoid strides that are large powers of two. Such addresses compete for the same few cache slots and evict each other. | same; [What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf) |
| For matrix-style loops, make the inner loop walk memory in order, then process the data in blocks that fit the cache. | What Every Programmer Should Know About Memory |
| The hardware prefetcher follows sequential and constant-stride streams, and stops at a page boundary. Lay data out so that it can follow. | same |
| Loop interchange, blocking, fusion and fission are the four standard reshapings of a loop nest for the cache. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| A load that needs a value still sitting in the store buffer waits for it. Histograms and in-place updates of the same slot hit this. | same |
| Integer division is one of the slowest instructions. Division by a constant becomes a multiply and a shift, and is cheapest on unsigned types. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), days 6 and 7 |
| Multiply by a precomputed reciprocal instead of dividing floats in a loop, and never mix `float` and `double` in one expression. | [Agner Fog](https://www.agner.org/optimize/) |
| For a small collection, a linear scan over densely packed keys beats any tree. | [Data-Oriented Design](https://www.dataorienteddesign.com/dodbook/) |

**Enforced by** `division-in-hot-loop`, `linked-list`, `node-container-in-hot-path` and
`default-prefetch-options` in the linter. Choosing the right algorithm is the part of this topic no
linter can do; the rules only remove the choices that are wrong on every machine.


## 10. Working with the compiler

**The rule: write the obvious code, then give the optimizer the facts it cannot prove.** A modern
compiler knows every arithmetic trick. What it lacks is knowledge about your program: that two
pointers never overlap, that a length cannot change inside a loop, that a branch is almost never
taken. When it cannot prove such a fact, it must generate code that is correct in the case you know
to be impossible, and that code is slower.

There are three facts worth stating again and again.

### Fact 1: this value cannot change behind your back

A loop that adds into a struct field through a pointer looks harmless. In C++ and Zig, the field
lives in memory that the input might overlap, so the compiler has to be ready to store it on every
iteration. Rust is the interesting case: `&mut self` already promises that nothing else can reach
the struct.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
impl Stats {
    /// In C++ this loop stores `total` to memory on every iteration, because
    /// `values` might contain it. Here `&mut self` proves that it cannot, so
    /// the compiler keeps the sum in a register and vectorizes the loop.
    pub fn add_all_field(&mut self, values: &[u64]) {
        for &value in values {
            self.total += value;
        }
    }
}
```

</td>
<td valign="top">

```cpp
/// `total` lives in memory behind `this`, and the elements have the same
/// type. For all the compiler knows, `values` could contain `this->total`,
/// so it loads, adds and stores `total` on every single iteration.
inline void Stats::add_all_member(std::span<const std::uint64_t> values) {
    for (const std::uint64_t value : values) {
        total += value;
    }
}
```

</td>
<td valign="top">

```zig
/// `stats` and `values` are both plain pointers, and nothing says they
/// point to different memory. For all the compiler knows, `values` could
/// contain `stats.total`, so it must be ready to store it every iteration.
pub fn addAllField(stats: *Stats, values: []const u64) void {
    for (values) |value| stats.total += value;
}
```

</td>
</tr>
</table>

A local variable cannot be reached through any pointer, so copying the field into a local states
the fact in every language. The compiler keeps the sum in a register and is free to vectorize.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
impl Stats {
    /// The explicit form. It compiles to the same loop.
    pub fn add_all(&mut self, values: &[u64]) {
        let mut total = self.total;
        for &value in values {
            total += value;
        }
        self.total = total;
    }
}
```

</td>
<td valign="top">

```cpp
/// A local cannot alias anything. It stays in a register, the loop
/// vectorizes, and the member is written once.
inline void Stats::add_all(std::span<const std::uint64_t> values) {
    std::uint64_t sum = total;
    for (const std::uint64_t value : values) {
        sum += value;
    }
    total = sum;
}
```

</td>
<td valign="top">

```zig
/// A local cannot alias anything. It stays in a register, the loop
/// vectorizes, and the field is written once.
pub fn addAll(stats: *Stats, values: []const u64) void {
    var total = stats.total;
    for (values) |value| total += value;
    stats.total = total;
}
```

</td>
</tr>
</table>

### Fact 2: these arrays do not overlap, and their lengths match

C++ says it with `__restrict` and by passing small values by value; Zig with `noalias` and
assertions on the lengths. In Rust the overlap question is settled by the types. What remains
there is the bounds check: `a[i]` can panic, and a loop that can exit in the middle is harder to
vectorize, so assert the lengths once and iterate instead of indexing.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Each `a[i]` and `b[i]` may panic, and a loop that can exit early cannot
/// be turned into straight vector code.
pub fn scale_add_indexed(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    for i in 0..dst.len() {
        dst[i] = a[i] * k + b[i];
    }
}

/// Prove the lengths once, outside the loop. The body can no longer panic.
/// (`&mut` already tells the compiler that `dst` overlaps nothing.)
pub fn scale_add(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    assert!(a.len() == dst.len());
    assert!(b.len() == dst.len());
    for ((d, &x), &y) in dst.iter_mut().zip(a).zip(b) {
        *d = x * k + y;
    }
}
```

</td>
<td valign="top">

```cpp
/// `dst` may overlap `a` or `b`, and `k` is a reference that a store to
/// `dst` could change. The compiler has to assume both can happen.
inline void scale_add_aliased(float* dst, const float* a, const float* b, const float& k,
                              std::size_t count) {
    for (std::size_t i = 0; i < count; ++i) {
        dst[i] = a[i] * k + b[i];
    }
}

/// Small values by value, and a promise that the arrays do not overlap.
inline void scale_add(float* __restrict dst, const float* __restrict a, const float* __restrict b,
                      float k, std::size_t count) {
    for (std::size_t i = 0; i < count; ++i) {
        dst[i] = a[i] * k + b[i];
    }
}
```

</td>
<td valign="top">

```zig
/// Three slices, and nothing says they do not overlap.
pub fn scaleAddAliased(dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = x * k + y;
}

/// `noalias` is the promise: nothing else in this call reaches `dst`'s memory.
pub fn scaleAdd(noalias dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = x * k + y;
}
```

</td>
</tr>
</table>

### Fact 3: this path is rare

Keep the failure path out of line and mark it cold. The hot path then costs one compare and one
branch that is never taken, and stays small enough to inline. The same snippets show a second
small fact: division by a constant is cheapest on unsigned types.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Unsigned division by a constant is one multiply and one shift. The signed
/// version needs extra instructions to round toward zero.
pub const fn bucket(offset: u32) -> u32 {
    offset / 4096
}

/// The slow path is out of line and marked cold, so the hot path stays small.
pub fn checked_get(values: &[u32], index: usize) -> u32 {
    match values.get(index) {
        Some(&value) => value,
        None => out_of_range(index, values.len()),
    }
}

#[cold]
#[inline(never)]
fn out_of_range(index: usize, len: usize) -> ! {
    panic!("index {index} out of range for length {len}")
}
```

</td>
<td valign="top">

```cpp
/// Unsigned division by a constant is one shift or one multiply. The signed
/// version needs extra instructions to round toward zero.
constexpr std::uint32_t bucket(std::uint32_t offset) {
    return offset / 4096;
}

[[noreturn, gnu::cold, gnu::noinline]] void out_of_range(std::size_t index, std::size_t size);

/// The slow path is out of line and marked cold, so the hot path stays small.
inline std::uint32_t checked_get(std::span<const std::uint32_t> values, std::size_t index) {
    if (index >= values.size()) [[unlikely]] {
        out_of_range(index, values.size());
    }
    return values[index];
}
```

</td>
<td valign="top">

```zig
/// Unsigned division by a constant is one shift or one multiply. The signed
/// version needs extra instructions to round toward zero.
pub fn bucket(offset: u32) u32 {
    return offset / 4096;
}

/// The slow path is marked cold, so the hot path stays small and falls through.
pub fn checkedGet(values: []const u32, index: usize) u32 {
    if (index >= values.len) {
        @branchHint(.cold);
        std.debug.panic("index {d} out of range for length {d}", .{ index, values.len });
    }
    return values[index];
}

/// Floating-point addition is not associative, so the compiler may not
/// reorder a sum. This scope gives it permission; the last bits may change.
pub fn sumReassociated(values: []const f32) f32 {
    @setFloatMode(.optimized); // acceptable: callers tolerate a different rounding
    var sum: f32 = 0;
    for (values) |value| sum += value;
    return sum;
}
```

</td>
</tr>
</table>

**Measured**, in nanoseconds per element on 4,096 elements:

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Sum into the field through a pointer | 0.255 | 0.051 | 0.051 | 0.299 | 0.051 |
| Sum into a local, store once | 0.255 | 0.050 | 0.050 | 0.081 | 0.050 |
| `scale_add`, may overlap | 0.255 | 0.054 | (not expressible) | 0.050 | 0.042 |
| `scale_add`, proved not to overlap | 0.255 | 0.053 | 0.053 | 0.049 | 0.042 |

Read this table as a map of where the facts matter today.

- **GCC needs the local accumulator**: 3.7 times faster with it. Clang and Zig 0.18 cope without, by
  testing for overlap at run time and jumping to a vectorized copy of the loop. Rust needs no help
  at all.
- **The no-overlap promise changed nothing measurable here.** All three vectorizing compilers emit
  that same run-time test. The promise removes the test and the scalar fallback copy, which makes
  the code smaller, not faster at this size. State the fact anyway: the run-time test is only
  generated for simple loops.
- **Zig 0.17 is at 0.255 in every row.** With the vectorizer off, no promise helps. Writing the loop
  with `@Vector` by hand brings it to 0.046.
- **Do not do the compiler's job for it.** I also tried a hand-unrolled version of the sum with
  four scalar accumulators. It measured 0.255 on GCC and 0.108 on Clang, against 0.069 and 0.054
  for the plain loop in the same run: the manual unrolling hid the pattern the vectorizer was
  looking for. It is not in the kit.

### Build settings are part of the source

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```toml
[profile.release]
opt-level = 3
lto = "fat"         # inline across crates
codegen-units = 1   # one unit: the optimizer sees everything

# Name a baseline when you need one; never
# ship target-cpu=native:
#   RUSTFLAGS="-C target-cpu=x86-64-v3"
```

</td>
<td valign="top">

```cmake
set(CMAKE_BUILD_TYPE Release)  # -O3
# Inline across translation units:
set(CMAKE_INTERPROCEDURAL_OPTIMIZATION_RELEASE ON)

# Name a baseline when you need one; never
# ship -march=native, and never -ffast-math
# for the whole build:
add_compile_options(-march=x86-64-v3)
```

</td>
<td valign="top">

```sh
# One compilation unit by default.
zig build -Doptimize=ReleaseFast -Dcpu=x86_64_v3

# Without -Dcpu the target is the build
# machine's own CPU, and the binary may not
# run anywhere else.
```

</td>
</tr>
</table>

**More from the sources**

| Technique | Source |
|---|---|
| Write `x * 10`, `x / 8`, a plain sum or a plain bit count. The compiler turns them into shifts, `lea`, a multiply by a magic constant, or a closed form. Hand-written versions are at best equal. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), days 1 to 5, 11 and 24 |
| Prefer range-based loops and standard algorithms to index loops that re-read a size or a pointer each time round. | same, days 8 and 9 |
| A span with a fixed extent lets the compiler unroll completely. Give it the trip count when you know it. | same, day 10 |
| A call can only be hoisted out of a loop if the compiler knows it has no side effects. Say so (`[[gnu::pure]]`, `[[gnu::const]]`), or hoist it yourself. | same, day 13 |
| Writing through a `char*`, or to a global, inside a loop forces everything to be reloaded, because bytes may alias anything. Work on locals and write back once. | same, days 14 and 15 |
| Inlining is what unlocks the other optimizations: constants propagate and dead branches disappear. It needs the body to be visible, so use headers, generics or link-time optimization. | same, day 17 |
| Split a function into a small inline check and a large out-of-line body. Callers pay for the check only. | same, day 18 |
| Comparisons against a fixed-size literal compile to a couple of integer compares, with no call to `memcmp`. | same, day 22 |
| Undefined behavior is a contract the optimizer relies on: a signed loop counter cannot overflow, so it can be widened; an unsigned one can wrap, so it cannot. | [Algorithms for Modern Hardware](https://en.algorithmica.org/hpc/) |
| Profile-guided optimization tells the compiler what is hot, what is cold and which branch goes which way. Add link-time and post-link layout optimization on top for large programs. | Algorithms for Modern Hardware; [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| Instead of fast-math for the whole build, switch off only what blocks you: the `errno` contract of the math functions and trapping semantics. | [Agner Fog](https://www.agner.org/optimize/) |
| When an optimization does not happen, ask three questions: did the compiler have the information, was the transformation legal, and is it implemented? Then read the assembly. | Algorithms for Modern Hardware |

**Enforced by** `member-accumulator`, `large-generic-function`, `inline-always-large`,
`float-mode-unjustified`, `native-cpu-in-build` and `fast-math-global` in the linter;
`needless_range_loop`, `manual_memcpy`, `inline_always` and the cast lints in clippy;
`performance-*` in clang-tidy.

## 11. Binary size

**The rule: know what every part of the binary is for, and pay for generic code once.** Size is a
performance property. Machine code has to fit in the instruction cache like data has to fit in the
data cache, large binaries start slower, and on embedded and WebAssembly targets size is the budget
itself.

Two things inflate a binary without anyone deciding to. The first is generic code: a template or
generic function is compiled again for every type it is used with. The second is everything the
toolchain adds by default: symbols, unwinding tables, formatting machinery, a statically linked
runtime.

**The example** tackles the first. Keep the generic part a one-line shell, and put the body in a
function that is compiled exactly once. (The C++ body lives in a `.cpp` file; the header shows its
declaration.)

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Generic shell: one copy per caller type, but each copy is a single call.
pub fn checksum<B: AsRef<[u8]>>(data: B) -> u32 {
    adler32(data.as_ref())
}

/// Non-generic core: compiled exactly once, whoever calls it.
fn adler32(data: &[u8]) -> u32 {
    const MODULUS: u32 = 65_521;
    let (mut a, mut b) = (1u32, 0u32);
    // 5552 is the longest run that cannot overflow u32 before the modulo.
    for block in data.chunks(5552) {
        for &byte in block {
            a += u32::from(byte);
            b += a;
        }
        a %= MODULUS;
        b %= MODULUS;
    }
    (b << 16) | a
}
```

</td>
<td valign="top">

```cpp
/// Non-template core, defined once in fundamentals.cpp.
std::uint32_t adler32(std::span<const std::byte> data) noexcept;

/// Template shell: one copy per caller type, but each copy is a single call.
template <typename Range>
std::uint32_t checksum(const Range& data) {
    return adler32(std::as_bytes(std::span{data}));
}
```

</td>
<td valign="top">

```zig
/// Generic shell: one copy per element type, but each copy is a single call.
pub fn checksum(comptime T: type, items: []const T) u32 {
    return adler32(std.mem.sliceAsBytes(items));
}

/// Non-generic core: compiled exactly once, whoever calls it.
noinline fn adler32(data: []const u8) u32 {
    const modulus = 65_521;
    var a: u32 = 1;
    var b: u32 = 0;
    var rest = data;
    // 5552 is the longest run that cannot overflow u32 before the modulo.
    while (rest.len > 0) {
        const block = rest[0..@min(rest.len, 5552)];
        for (block) |byte| {
            a += byte;
            b += a;
        }
        a %= modulus;
        b %= modulus;
        rest = rest[block.len..];
    }
    return (b << 16) | a;
}
```

</td>
</tr>
</table>

The second source of size is handled in the build. A size-focused configuration next to the
speed-focused one costs a few lines:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```toml
[profile.release-small]
inherits = "release"
opt-level = "z"     # optimize for size
panic = "abort"     # no unwinding tables
strip = true        # no symbols

# cargo build --profile release-small
```

</td>
<td valign="top">

```sh
g++ -std=c++20 -Os \
    -ffunction-sections -fdata-sections \
    -Wl,--gc-sections -s \
    checksum_main.cpp fundamentals.cpp
```

</td>
<td valign="top">

```sh
zig build -Doptimize=ReleaseSmall -Dstrip=true

# build.zig passes the option on:
#   .strip = b.option(bool, "strip", "..."),
```

</td>
</tr>
</table>

**Measured**: the size in bytes of the same command-line tool, which reads standard input and
prints its checksum. All three print `11e60398` for the input `Wikipedia`.

| Build | Rust | Zig 0.17 | C++ (GCC), dynamic | C++ (GCC), static |
|---|---|---|---|---|
| Tuned for speed | 393,664 | 4,041,176 | 16,936 | 979,856 |
| Speed, symbols stripped | | 241,528 | | |
| Tuned for size, stripped | 297,480 | 151,848 | 14,560 | 772,320 |

Three lessons sit in this table. Zig's unstripped binary is 94% debug information: strip before you
compare anything. The dynamically linked C++ binary is tiny only because its runtime lives in a
shared library that the table does not count; the static column is the honest comparison. And Rust
stops near 300 KB because its standard library ships precompiled for speed; going lower means
rebuilding it, which is where the min-sized-rust guide continues.

**More from the sources**

| Technique | Source |
|---|---|
| Apply the steps in order of effort: release build, strip, optimize for size, link-time optimization, one codegen unit, abort on panic. Then rebuild the standard library for size, and only then give up `std`. | [min-sized-rust](https://github.com/johnthagen/min-sized-rust) |
| Find the generic functions that were instantiated most often and the crates that contribute most, before changing any code. | same (`cargo-llvm-lines`, `cargo-bloat`) |
| Profile size like time: by section, by symbol and by source file, and diff two builds to see what a change cost. File size and loaded size are different numbers. | [Bloaty](https://github.com/google/bloaty) |
| A minimal program goes from about 4 KB to 45 bytes once start-up code, the C library, section tables and finally parts of the header itself are removed. Nothing in an executable is there by necessity. | [A Whirlwind Tutorial on Creating Really Teensy ELF Executables](https://www.muppetlabs.com/~breadbox/software/tiny/teensy.html) |
| Every template instantiation is a copy. When the instruction cache is the bottleneck, optimizing for size is optimizing for speed. | [Agner Fog](https://www.agner.org/optimize/); [What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf) |
| Inlining, unrolling and loop unswitching all trade size for speed. Forced inlining of a large function multiplies it by its number of call sites. | [Advent of Compiler Optimisations](https://xania.org/AoCO2025-archive), days 12, 17 and 18 |
| Every dependency is code you ship. Count them. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |

**Enforced by** `large-generic-function`, `inline-always-large` and `release-build-not-tuned` in the
linter. A size budget is best enforced in continuous integration: build the size profile and fail
when the binary grows past a recorded number.

## 12. I/O and system calls

**The rule: cross the kernel boundary in batches.** A system call is not a function call. The CPU
switches privilege level, saves state, and comes back to caches that the kernel has partly
overwritten. That costs on the order of a hundred nanoseconds before any real work happens. A
program that calls the kernel once per line, per record or per event spends its time on the
crossing, not on the data.

The fix is always the same: collect work in user space, then hand the kernel a lot of it at once.

**The example** writes one million lines to a file. The careless version reaches the kernel for
every line. In C++ the trap has a name, `std::endl`, which writes a newline and then flushes. Zig
makes the buffer an argument of the writer, so an unbuffered writer is something you have to ask
for.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Every `writeln!` on a bare `File` is at least one `write` system call.
///
/// # Errors
/// Returns the first error reported by the operating system.
pub fn write_lines_unbuffered(mut file: File, count: u32) -> io::Result<()> {
    for i in 0..count {
        writeln!(file, "{i}")?;
    }
    Ok(())
}
```

</td>
<td valign="top">

```cpp
/// `std::endl` writes '\n' and then flushes: one `write` system call per line.
inline void write_lines_flushing(std::ostream& out, std::uint32_t count) {
    for (std::uint32_t i = 0; i < count; ++i) {
        out << i << std::endl;
    }
}
```

</td>
<td valign="top">

```zig
/// A writer with no buffer: every piece of every `print` is a system call.
pub fn writeLinesUnbuffered(io: Io, file: Io.File, count: u32) !void {
    var writer = file.writer(io, &.{});
    const out = &writer.interface;
    for (0..count) |i| try out.print("{d}\n", .{i});
}
```

</td>
</tr>
</table>

The buffered version formats into 64 KiB of user-space memory and calls the kernel once per full
buffer. In all three, the final flush is explicit and its result is checked: a buffered writer
that is simply dropped can lose the last block of output without telling anyone.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Format into a 64 KiB buffer in user space: one system call per 64 KiB.
///
/// # Errors
/// Returns the first error reported by the operating system, including one
/// that only surfaces at the final flush.
pub fn write_lines(file: File, count: u32) -> io::Result<()> {
    let mut out = BufWriter::with_capacity(64 * 1024, file);
    for i in 0..count {
        writeln!(out, "{i}")?;
    }
    out.flush() // explicit: dropping the writer would swallow a late error
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// The buffer is an explicit argument, so its size is a visible decision.
/// 64 KiB here: one system call per 64 KiB of output.
pub fn writeLines(io: Io, file: Io.File, count: u32) !void {
    var buffer: [64 * 1024]u8 = undefined;
    var writer = file.writer(io, &buffer);
    const out = &writer.interface;
    for (0..count) |i| try out.print("{d}\n", .{i});
    try out.flush(); // the last partial buffer, and the last chance to see an error
}
```

</td>
</tr>
</table>

**Measured**: one million lines, with the number of `write` system calls read from `/proc/self/io`.

| Variant | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang |
|---|---|---|---|---|---|
| Unbuffered: system calls | 2,000,000 | 2,000,000 | 2,000,000 | 1,000,000 | 1,000,000 |
| Unbuffered: ns per line | 227 | 273 | 217 | 115 | 122 |
| Buffered: system calls | 106 | 106 | 106 | 106 | 106 |
| Buffered: ns per line | 8.1 | 9.8 | 13.9 | 21.8 | 24.6 |

Buffering removes 99.99% of the system calls and makes the loop 5 to 28 times faster. Two details
are worth a second look. Unbuffered Rust and Zig make **two** calls per line, because the formatter
hands the number and the newline to the file separately; C++ makes one because the stream assembles
the line before `endl` flushes it. And once buffering is in place, C++ is the slowest: with the
kernel out of the picture, the cost that remains is `iostream` formatting. The assembly section
replaces it and reaches 3.5 ns per line.

**More from the sources**

| Technique | Source |
|---|---|
| `io_uring` is batching built into the interface: the program fills a queue of requests that it shares with the kernel and enters the kernel once for all of them. | [Lord of the io_uring](https://unixism.net/loti/) |
| A kernel-side polling thread removes even that one call. Buffers registered in advance are not mapped again for every request. | same |
| Requests complete in any order: tag each one, and link the ones that must run in sequence. Use the `liburing` helper library, not the raw interface. | same |
| Count system calls before optimizing anything else (`strace -c`, `perf trace`). Then look at where threads wait off the CPU. | [Systems Performance](https://www.brendangregg.com/systems-performance-2nd-edition-book.html) |
| Read and write files sequentially, in blocks of at least a few kilobytes. | [Agner Fog](https://www.agner.org/optimize/) |
| Optimize in the order network, disk, memory, CPU: the slowest resource first. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| A page fault is a system call you did not write. Touch memory before the latency-critical phase, and avoid unmapping in one thread while others run. | [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book) |
| A good lock never enters the kernel when it is uncontended. The system call is for the slow path only. | [Rust Atomics and Locks](https://marabos.nl/atomics/) |

**Enforced by** `endl`, `unbuffered-writer`, `unbuffered-file-write`, `print-in-loop`,
`flush-in-loop` and `io-call-in-loop` in the linter; `print_stdout`, `unbuffered_bytes` and
`unused_io_amount` in clippy; `performance-avoid-endl` and `cert-err33-c` in clang-tidy.

## 13. Correctness tooling

**The rule: every fast version needs a slow version to check it against, and a machine to do the
checking.** The techniques in this article remove the things that make bugs visible: bounds checks,
obvious control flow, one-element-at-a-time logic. Without tooling, optimized code is where the
off-by-one in the tail loop hides for a year. With it, optimizing becomes safe enough to do
routinely.

Three layers, from cheapest to most thorough:

1. **Assertions** state what a function expects and what it promises. They cost one predictable
   branch each, and they turn silent corruption into a crash on the line that caused it.
2. **Differential tests** run the fast version and the obvious version on the same input and
   compare. The obvious version is the specification.
3. **Fuzzers and sanitizers** generate the inputs you did not think of and catch the memory and
   threading errors that produce no wrong output today.

Assertions first. The standard C++ `assert` disappears in release builds, which is exactly where
the optimized code runs, so the kit uses a `CHECK` that stays on, with its failure path out of line.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// Assertions state the contract on the way in and check the result on the
/// way out. They cost one predictable branch each and turn silent corruption
/// into a crash at the line that caused it.
pub fn filter_below_checked(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(
        out.len() >= values.len(),
        "out must have room for every value"
    );
    let kept = filter_below(values, limit, out);
    assert!(kept <= values.len());
    debug_assert!(out[..kept].iter().all(|&value| value < limit));
    kept
}
```

</td>
<td valign="top">

```cpp
/// The failure path is out of line and cold, so a check costs the hot path
/// one compare and one never-taken branch.
[[noreturn, gnu::cold, gnu::noinline]] inline void check_failed(const char* what, const char* file,
                                                                int line) {
    (void)std::fprintf(stderr, "%s:%d: check failed: %s\n", file, line, what);
    std::abort();
}

/// Unlike `assert`, this stays on in release builds.
#define CHECK(condition)                                                                           \
    ((condition) ? static_cast<void>(0) : ::fund::check_failed(#condition, __FILE__, __LINE__))

/// Checks state the contract on the way in and verify the result on the way
/// out. They turn silent corruption into a crash at the line that caused it.
inline std::size_t filter_below_checked(std::span<const std::uint32_t> values, std::uint32_t limit,
                                        std::span<std::uint32_t> out) {
    CHECK(out.size() >= values.size());
    const std::size_t kept = filter_below(values, limit, out);
    CHECK(kept <= values.size());
    CHECK(std::all_of(out.begin(), out.begin() + static_cast<std::ptrdiff_t>(kept),
                      [limit](std::uint32_t value) { return value < limit; }));
    return kept;
}
```

</td>
<td valign="top">

```zig
/// Assertions state the contract on the way in and check the result on the
/// way out. In Debug and ReleaseSafe builds a failed assertion is a crash at
/// the line that caused it, instead of silent corruption later.
pub fn filterBelowChecked(values: []const u32, limit: u32, out: []u32) usize {
    assert(out.len >= values.len);
    const kept = branchless.filterBelow(values, limit, out);
    assert(kept <= values.len);
    for (out[0..kept]) |value| assert(value < limit);
    return kept;
}
```

</td>
</tr>
</table>

Then the differential check, written as one function that takes arbitrary bytes. The unit tests call
it with random input, and the same function is the whole body of a fuzz target: `cargo fuzz` in
Rust, libFuzzer in C++, and the fuzzer built into Zig's test runner.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug. `cargo fuzz` and the unit test below both call it.
pub fn check_filter(bytes: &[u8]) {
    let Some((&limit, rest)) = bytes.split_first() else {
        return;
    };
    let values: Vec<u32> = rest.iter().map(|&byte| u32::from(byte)).collect();
    let mut fast = vec![0; values.len()];
    let mut slow = vec![0; values.len()];
    let kept_fast = filter_below_checked(&values, u32::from(limit), &mut fast);
    let kept_slow = filter_below_branchy(&values, u32::from(limit), &mut slow);
    assert_eq!(fast[..kept_fast], slow[..kept_slow]);
}
```

</td>
<td valign="top">

```cpp
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug. libFuzzer and the unit test both call it.
inline void check_filter(std::span<const std::uint8_t> bytes) {
    if (bytes.empty()) {
        return;
    }
    const std::uint32_t limit = bytes[0];
    const std::vector<std::uint32_t> values(bytes.begin() + 1, bytes.end());
    std::vector<std::uint32_t> fast(values.size());
    std::vector<std::uint32_t> slow(values.size());
    const std::size_t kept_fast = filter_below_checked(values, limit, fast);
    const std::size_t kept_slow = filter_below_branchy(values, limit, slow);
    CHECK(kept_fast == kept_slow);
    CHECK(std::equal(fast.begin(), fast.begin() + static_cast<std::ptrdiff_t>(kept_fast),
                     slow.begin()));
}

extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t* data, std::size_t size) {
    fund::check_filter({data, size});
    return 0;
}
```

</td>
<td valign="top">

```zig
/// The body of a fuzz target: arbitrary bytes in, both versions run, any
/// difference is a bug.
pub fn checkFilter(gpa: std.mem.Allocator, bytes: []const u8) !void {
    if (bytes.len == 0) return;
    const limit: u32 = bytes[0];
    const count = bytes.len - 1;
    const buffers = try gpa.alloc(u32, 3 * count);
    defer gpa.free(buffers);
    const values = buffers[0..count];
    const fast = buffers[count .. 2 * count];
    const slow = buffers[2 * count ..];
    for (values, bytes[1..]) |*value, byte| value.* = byte;
    const kept_fast = filterBelowChecked(values, limit, fast);
    const kept_slow = branchless.filterBelowBranchy(values, limit, slow);
    try std.testing.expectEqualSlices(u32, slow[0..kept_slow], fast[0..kept_fast]);
}

// `zig build test --fuzz` keeps generating inputs for this test.
test "fuzz: branchless filter matches the branchy one" {
    try std.testing.fuzz({}, fuzzFilter, .{});
}

fn fuzzFilter(_: void, smith: *std.testing.Smith) !void {
    var bytes: [256]u8 = undefined;
    const len = smith.valueRangeAtMost(u16, 0, bytes.len);
    smith.bytes(bytes[0..len]);
    try checkFilter(std.testing.allocator, bytes[0..len]);
}
```

</td>
</tr>
</table>

**Measured: what the tooling caught while this article was written.** Performance work produced
four real defects in a few hundred lines; none of them changed a benchmark number, and each was
caught by a machine or by writing down a proof.

| Defect | Caught by |
|---|---|
| The hand-written insertion sort from the assembly section iterated over the range `1..0` on an empty list. | Zig's integer-overflow check, inside a randomized differential test, on the first run. |
| A prefetch address was computed with pointer arithmetic that runs past the end of the array, which is undefined behavior in C++ even if the pointer is never read. | Review while writing the bounds argument for the comment; fixed by doing the arithmetic on integers. |
| The kit's own layout helper used one assertion for two conditions. | The build-time linter: the Rust example refused to compile until it was split. |
| Three benchmarks reported numbers that were artifacts (topic 7). | Reading the assembly after a result looked too good. |

The C++ tests also pass under GCC's address, undefined-behavior and thread sanitizers, and the Zig
tests pass in its safe build modes. One gap to be honest about: the fuzz entry points are in the
kit, but the sandbox had no libFuzzer runtime, so here they ran only as randomized unit tests.

**More from the sources**

| Technique | Source |
|---|---|
| Safety first, then performance, then developer experience, in that order when they conflict. | [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) |
| Assert arguments, return values and invariants: at least two assertions per function on average. Assert what must hold and what must not. | Tiger Style |
| One condition per assertion, so a failure names its cause. Assert relationships between compile-time constants, and the sizes of types. | Tiger Style |
| Put a bound on every loop and every queue, avoid recursion, and handle every error: most catastrophic failures start as a non-fatal error that was handled badly. | Tiger Style |
| The address sanitizer finds out-of-bounds and use-after-free at about twice the run time. The thread sanitizer finds data races at 2 to 20 times. The memory sanitizer finds reads of uninitialized memory, and needs every library instrumented. | [Sanitizers wiki](https://github.com/google/sanitizers/wiki) |
| A fuzz target is one function taking bytes. It must be deterministic and fast, and must never exit. Keep the corpus it finds and replay it as a regression test. | [libFuzzer](https://llvm.org/docs/LibFuzzer.html) |
| Combine the fuzzer with the sanitizers: the fuzzer finds the input, the sanitizer notices the damage. | libFuzzer |
| Memory-ordering bugs can be invisible on x86 and real on ARM. Test concurrent code on both. | [Rust Atomics and Locks](https://marabos.nl/atomics/) |
| Force each dispatch path in tests. The AVX2 path is not tested by a machine that picks AVX-512. | [Agner Fog](https://www.agner.org/optimize/) |
| A generation counter in a handle turns use-after-free from a memory error into a failed lookup. | [Handles are the better pointers](https://floooh.github.io/2018/06/17/handles-vs-pointers.html) |

**Enforced by** `missing-assertion`, `compound-assertion`, `swallowed-error`, `unbounded-loop`,
`exception-in-hot-path` and `allow-without-reason` in the linter; `unwrap_used`,
`undocumented_unsafe_blocks`, `let_underscore_must_use` and `allow_attributes_without_reason` in
clippy; `bugprone-*`, `cert-err33-c` and warnings-as-errors for C++; `perf_sanitize(target address)`
in the CMake module.


## The scoreboard: one implementation, five toolchains

**No language wins. The spread between compilers is small where the code is explicit and large
where the code leans on the optimizer or the standard library.** This table collects the "after"
version of each kernel, exactly as shown in the topics above.

| Kernel | Unit | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang | Slowest / fastest |
|---|---|---|---|---|---|---|---|
| 5. Explicit SIMD sum | ns/element | 0.075 | 0.075 | 0.069 | 0.074 | 0.065 | 1.2 |
| 6. SIMD, four accumulators | ns/element | 0.043 | 0.043 | 0.049 | 0.042 | 0.037 | 1.3 |
| 9. Eytzinger search | ns/lookup | 141 | 138 | 170 | 155 | 130 | 1.3 |
| 4. Branchless filter | ns/element | 0.26 | 0.25 | 0.37 | 0.28 | 0.24 | 1.5 |
| 3. Struct of arrays | ns/particle | 0.81 | 0.55 | 0.55 | 0.54 | 0.56 | 1.5 |
| 1. Table lookup | ns/shape | 0.55 | 0.61 | 0.57 | 0.54 | 0.95 | 1.8 |
| 5. Scalar conditional sum | ns/element | 1.39 | 1.41 | 1.23 | 0.79 | 0.50 | 2.8 |
| 8. Arena per request | ns/request | 616 | 617 | 203 | 519 | 560 | 3.0 |
| 12. Buffered output | ns/line | 8.1 | 9.8 | 13.9 | 21.8 | 24.6 | 3.0 |
| 10. Sum into a local | ns/element | 0.255 | 0.050 | 0.050 | 0.081 | 0.050 | 5.1 |

The rows are sorted by spread, and the order tells the story:

- **Top three rows: explicit code.** Intrinsics, `@Vector`, macerator, a hand-laid-out tree. All
  five toolchains land within 30% of each other, which on this machine is close to noise. When the
  source says exactly what should happen, the language stops mattering.
- **Middle rows: optimizer-dependent code.** Each compiler makes one questionable choice somewhere:
  Rust keeps a bounds check, Clang fuses a multiply into the wrong place, Zig 0.17 does not
  vectorize.
- **Bottom rows: library-dependent code.** The largest gaps are not the compiler at all. They are
  the standard library's sort, its string type and its number formatting.
- **Every toolchain is fastest somewhere and slowest somewhere.** Clang leads six rows and trails
  two. Zig leads output and trails the auto-vectorized loops. Rust leads the arena and trails the
  filter.

The large differences between the Zig 0.17 and 0.18 columns are exactly the rows that depend on the
loop vectorizer (struct of arrays, sum into a local).

## Reading the assembly: why they differ, and how to level them

**Every gap in the scoreboard has a cause you can read in the inner loop, and almost every one
closes with a source change of a few lines.** The method is the same each time: find the inner
loop, find the register that is both read and written in every iteration (the dependency chain),
and look at what sits on that chain and what calls or branches are inside the loop.

To get the assembly: `cargo rustc --release -- --emit asm` for Rust, `-S -masm=intel` for GCC and
Clang, `-femit-asm` for Zig. The kit's `tools/looptext.py` prints just the innermost loop of a
named function. One Rust-specific trap: small functions are inlined across crates and never appear
in the library's own assembly, so the kit calls each kernel from a probe binary.

### Fused multiply-add: wrong place in Clang, missing in Rust and Zig

The table kernel from topic 1 runs at 0.95 ns under Clang and 0.54 under GCC. Clang's loop:

```asm
movzx       edx, byte ptr [rdi]
vmovss      xmm1, dword ptr [rcx + 4*rdx]      ; factor = table[kind]
vmulss      xmm1, xmm1, dword ptr [rdi + 4]    ; factor * width
vfmadd231ss xmm0, xmm1, dword ptr [rdi + 8]    ; total += that * height
add         rdi, 12
cmp         rdi, rax
jne         .loop
```

`xmm0` is the running total. Clang merged the last multiply and the addition into one fused
multiply-add, which sounds like a win: one instruction fewer. But the total now passes through a
4-cycle instruction every iteration where a plain add takes 2. The loop cannot run faster than its
chain, so it runs at half speed. Computing the product in its own statement keeps the multiply off
the chain: C and C++ compilers fuse within one expression but not across statements. Clang then
emits `vmulss`, `vmulss`, `vaddss xmm0, xmm0, xmm1`: one instruction more, and 0.48 ns, the fastest
of all five.

The reverse case exists too. Rust and Zig never fuse `x * k + y` on their own, so a loop that would
benefit must ask with `mul_add` or `@mulAdd`. That took `scale_add` from 0.053 to 0.047 in Rust and
to 0.046 in Zig 0.18.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// `mul_add` asks for one fused multiply-add instruction. C and C++ compilers
/// fuse `x * k + y` on their own; Rust only does it when asked. Without FMA
/// hardware this becomes a slow library call, so use it in code built for
/// a target that has it.
pub fn scale_add_fused(dst: &mut [f32], a: &[f32], b: &[f32], k: f32) {
    assert!(a.len() == dst.len());
    assert!(b.len() == dst.len());
    for ((d, &x), &y) in dst.iter_mut().zip(a).zip(b) {
        *d = x.mul_add(k, y);
    }
}
```

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// `@mulAdd` asks for one fused multiply-add instruction. C and C++ compilers
/// fuse `x * k + y` on their own; Zig and Rust only do it when asked.
pub fn scaleAddFused(noalias dst: []f32, a: []const f32, b: []const f32, k: f32) void {
    assert(a.len == dst.len);
    assert(b.len == dst.len);
    for (dst, a, b) |*d, x, y| d.* = @mulAdd(f32, x, k, y);
}
```

</td>
</tr>
</table>

The Rust form comes with a warning I verified: in a build whose target lacks FMA, `mul_add`
compiles to a call into the math library, which is far slower than the multiply and add it
replaced. This is why the kit's clippy policy leaves `suboptimal_flops` off.

### A select on the dependency chain

The scalar conditional sum of topic 5 costs 1.2 to 1.4 ns in Rust and Zig and 0.5 in Clang, from
the same LLVM. For `if value < limit { sum += value }`, rustc and Zig hand LLVM the form "new sum =
condition ? sum + value : sum". The select between old and new sum sits on the chain, after the
add. Clang's front end produces "sum += condition ? value : 0": the select happens off to the side
and only the add is serial. Writing that form by hand levels everyone:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
pub fn sum_below_select(values: &[f32], limit: f32) -> f32 {
    let mut sum = 0.0;
    for &value in values {
        sum += if value < limit { value } else { 0.0 };
    }
    sum
}
```

</td>
<td valign="top">

```cpp
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
inline float sum_below_select(std::span<const float> values, float limit) {
    float sum = 0.0f;
    for (const float value : values) {
        sum += value < limit ? value : 0.0f;
    }
    return sum;
}
```

</td>
<td valign="top">

```zig
/// The same sum with the select moved off the dependency chain: each
/// iteration adds either the value or zero, so only the add is serial.
pub fn sumBelowSelect(values: []const f32, limit: f32) f32 {
    var sum: f32 = 0;
    for (values) |value| sum += if (value < limit) value else 0;
    return sum;
}
```

</td>
</tr>
</table>

All five toolchains then measure between 0.48 and 0.58. GCC, which had compiled the original into a
real branch, benefits as well.

### A bounds check the compiler cannot remove

The branchless filter stores to `out[kept]`. `kept` can never exceed the number of values seen, and
the function asserts that `out` is long enough, but that reasoning spans the whole loop and the
Rust compiler does not make it. The check stays in every iteration, and so does its branch to the
panic path. This is the one place in the kit where `unsafe` is the right tool, with the proof
written next to it. For symmetry the C++ and Zig columns show the no-overlap variants I tried
there:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
/// The safe version checks `kept < out.len()` on every store. The check can
/// never fail (`kept` is at most the number of values seen so far), but the
/// compiler cannot see that, so it stays in the loop. This version removes it.
pub fn filter_below_unchecked(values: &[u32], limit: u32, out: &mut [u32]) -> usize {
    assert!(out.len() >= values.len());
    let mut kept = 0;
    for &value in values {
        // SAFETY: kept <= number of values already visited < values.len() <= out.len().
        unsafe { *out.get_unchecked_mut(kept) = value };
        kept += usize::from(value < limit);
    }
    kept
}
```

</td>
<td valign="top">

```cpp
/// `out` is promised not to overlap `values`, so a store to it cannot change
/// a value that has not been read yet. The compiler is then free to read ahead.
inline std::size_t filter_below_restrict(const std::uint32_t* __restrict values, std::size_t count,
                                         std::uint32_t limit, std::uint32_t* __restrict out) {
    std::size_t kept = 0;
    for (std::size_t i = 0; i < count; ++i) {
        const std::uint32_t value = values[i];
        out[kept] = value;
        kept += static_cast<std::size_t>(value < limit);
    }
    return kept;
}
```

</td>
<td valign="top">

```zig
/// `out` is promised not to overlap `values`, so a store to it cannot change
/// a value that has not been read yet. The compiler is then free to read ahead.
pub fn filterBelowNoalias(values: []const u32, limit: u32, noalias out: []u32) usize {
    assert(out.len >= values.len);
    var kept: usize = 0;
    for (values) |value| {
        out[kept] = value;
        kept += @intFromBool(value < limit);
    }
    return kept;
}
```

</td>
</tr>
</table>

Rust goes from 0.37 to 0.25, level with the others. The C++ and Zig variants changed nothing: their
loops were already the same as Rust's unchecked one.

### Vectorized is not the same as faster, and not vectorized is not the end

On the array-of-structs loop, GCC is the slowest at 3.93 ns against 2.3 for everyone else, and it is
the only one that vectorized. Clang's loop is seven instructions: load one particle's `x` and `y`,
one multiply-add, store. GCC's loop is 55 instructions that collect fields from several 64-byte
structs into vector registers with shuffles and extract them again afterwards. The gathering costs
more than the arithmetic saves. No flag is needed to fix it: the struct-of-arrays layout gives
every compiler a loop it vectorizes well, and all five converge on 0.55.

GCC also trails on the plain sum (0.081 against 0.050). It vectorizes with one accumulator where
LLVM interleaves four, the automatic form of topic 6.1. I found no source-level change that helps
GCC without hurting the others; the portable answer is the explicit four-accumulator kernel, where
GCC measures 0.042.

Every 0.255 in the Zig 0.17 column is a scalar loop that the other compilers vectorized. Until the
vectorizer returns in a release, write the vectors yourself; the code is the same on 0.18. Side by
side, this is the form of the same sum that each toolchain needs: nothing special in Rust, a local
in C++, explicit vectors in Zig 0.17.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
impl Stats {
    /// In C++ this loop stores `total` to memory on every iteration, because
    /// `values` might contain it. Here `&mut self` proves that it cannot, so
    /// the compiler keeps the sum in a register and vectorizes the loop.
    pub fn add_all_field(&mut self, values: &[u64]) {
        for &value in values {
            self.total += value;
        }
    }
}
```

</td>
<td valign="top">

```cpp
/// A local cannot alias anything. It stays in a register, the loop
/// vectorizes, and the member is written once.
inline void Stats::add_all(std::span<const std::uint64_t> values) {
    std::uint64_t sum = total;
    for (const std::uint64_t value : values) {
        sum += value;
    }
    total = sum;
}
```

</td>
<td valign="top">

```zig
/// For Zig 0.16 and 0.17, whose builds leave the loop vectorizer off: the
/// same sum with the SIMD and the four accumulators written out.
pub fn addAllVectors(stats: *Stats, values: []const u64) void {
    const lanes = comptime std.simd.suggestVectorLength(u64) orelse 2;
    const Vec = @Vector(lanes, u64);
    var sums: [4]Vec = @splat(@splat(0));
    var i: usize = 0;
    while (i + 4 * lanes <= values.len) : (i += 4 * lanes) {
        inline for (&sums, 0..) |*sum, chain| sum.* +%= values[i + chain * lanes ..][0..lanes].*;
    }
    var total = stats.total +% @reduce(.Add, (sums[0] +% sums[1]) +% (sums[2] +% sums[3]));
    for (values[i..]) |value| total +%= value;
    stats.total = total;
}
```

</td>
</tr>
</table>

With it, Zig 0.17 goes from 0.255 to 0.046, the fastest in its row.

### The standard library: a small sort and a large string

The arena example runs at 617 ns in Zig and 203 in Rust, and switching to a fixed buffer only
brought Zig to 528. So the allocator was not the problem. A profile under `callgrind` counted about
7,600 instructions per 13-word request, more than half of them in the sort: for short inputs Zig's
standard library runs an insertion sort that swaps neighbouring elements, and each swap moves two
16-byte slices through memory; the comparison is a byte-by-byte loop. Rust's small sort shifts
elements past a hole instead and compares with `memcmp`. A shifting insertion sort is ten lines.

The C++ arena version sorts `std::pmr::string` objects. Each is 32 bytes and has a move constructor
that must handle the small-string case, so the sort moves twice the bytes of Rust's 16-byte `&str`
and branches on every move. Storing the lower-cased bytes in the arena and sorting 16-byte
`std::string_view`s keeps the allocation pattern and halves the element.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

*Unchanged from topic 8. Rust's standard small sort already shifts instead of swapping, and it compares with memcmp.*

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

```zig
/// Insertion sort that shifts instead of swapping: each word is written once
/// per position it passes, and the word being placed stays in registers.
/// Meant for the short lists this module sorts; longer ones go to the
/// standard library.
fn sortWords(words: [][]const u8) void {
    if (words.len > short_sort_len_max) {
        return std.mem.sortUnstable([]const u8, words, {}, lessThan);
    }
    if (words.len < 2) return; // also keeps the range below from running backwards
    for (1..words.len) |i| {
        const word = words[i];
        var hole = i;
        while (hole > 0 and std.mem.lessThan(u8, word, words[hole - 1])) : (hole -= 1) {
            words[hole] = words[hole - 1];
        }
        words[hole] = word;
    }
}

const short_sort_len_max = 24;

pub fn distinctWordsShortSort(scratch: Allocator, request: []const u8) Allocator.Error!usize {
    var words: std.ArrayList([]const u8) = .empty;
    var tokens = std.mem.tokenizeScalar(u8, request, ' ');
    while (tokens.next()) |word| {
        try words.append(scratch, try std.ascii.allocLowerString(scratch, word));
    }
    sortWords(words.items);
    return countDistinctSorted(words.items);
}

pub fn serveShortSort(buffer: []u8, requests: []const []const u8) Allocator.Error!usize {
    var scratch: std.heap.FixedBufferAllocator = .init(buffer);
    var total: usize = 0;
    for (requests) |request| {
        total += try distinctWordsShortSort(scratch.allocator(), request);
        scratch.reset();
    }
    return total;
}
```

</td>
</tr>
</table>

Zig goes from 528 to 168, ahead of Rust; C++ from 519 and 560 to 251 and 228. (The early return for
lists shorter than two in the Zig sort is the empty-input bug from topic 13.) I first tried a
cleverer fix for Zig, sorting on a precomputed 8-byte integer prefix; it made things worse, because
the elements grew to 24 bytes and the swaps got more expensive. Profile before choosing the fix.

Buffered output is the same pattern. With the system calls gone, C++ was the slowest at 22 to 25 ns
per line, and the time is inside `operator<<`: a sentry object, a locale lookup and a virtual call
for every number. `std::to_chars` does only the conversion.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

*Unchanged from topic 12 (13.9 ns per line). The C++ column now shows what Rust could gain by formatting integers into its own buffer.*

</td>
<td valign="top">

```cpp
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
```

</td>
<td valign="top">

*Unchanged from topic 12 (8.1 ns per line).*

</td>
</tr>
</table>

C++ goes from 22 ns to 3.5, the fastest in its row by a factor of two.

### The scoreboard after leveling

| Kernel | Zig 0.17 | Zig 0.18 | Rust | C++ GCC | C++ Clang | Slowest / fastest (before) |
|---|---|---|---|---|---|---|
| 1. Table lookup | 0.55 | 0.61 | 0.57 | 0.54 | **0.48** | 1.3 (1.8) |
| 3. Struct of arrays | **0.54** | 0.55 | 0.55 | 0.54 | 0.56 | 1.0 (1.5) |
| 4. Branchless filter | 0.26 | 0.25 | **0.25** | 0.28 | 0.23 | 1.2 (1.5) |
| 5. Scalar conditional sum | **0.55** | **0.55** | **0.58** | **0.55** | 0.48 | 1.2 (2.8) |
| 8. Arena per request | **168** | **174** | 203 | **251** | **228** | 1.5 (3.0) |
| 10. Sum into a local | **0.046** | 0.050 | 0.050 | 0.081 | 0.050 | 1.8 (5.1) |
| 12. Buffered output | 8.1 | 9.8 | 13.9 | **3.5** | **3.6** | 4.0 (3.0) |

Bold marks a cell that changed. Six of the seven gaps shrink, most of them to within noise. The
seventh grows, because the C++ fix overshot: it is now Rust and Zig that could learn from it and
format into their own buffer. That is the general lesson of this section. "Which language is
fastest" was never the useful question. "What did this compiler do with this loop, and what is the
smallest change that gets the best known loop out of it" is, and it has an answer every time.

## Build-time enforcement: one rule set, three build systems

**Each language gets three layers of checking, all three run inside the normal build, and a finding
in any of them stops the build.** Knowing the thirteen topics does not keep them in a codebase; a
check that fails the build does. This matters more when a model writes the code, because a model
will happily produce the textbook version again tomorrow.

| Layer | Rust | C++ | Zig |
|---|---|---|---|
| 1. The compiler, with warnings as errors | `[lints.rust]` table | 18 warning flags and `-Werror`, plus a few per compiler | The compiler is already strict: unused variables and ignored errors do not compile |
| 2. The ecosystem linter, with a curated policy | clippy: 91 lints and 5 lint groups, mapped to the topics, thresholds in `clippy.toml` | clang-tidy: 39 checks and check groups with options, including the struct-padding analyzer | `zig fmt --check` |
| 3. `perf_tidy.py`: the rules no existing tool has | 40 rules | 41 rules | 39 rules |
| How it gates the build | `build.rs` prints `cargo::error` | `include(PerfLint.cmake)` and `perf_lint(target)` | `perf_lint.addTo(b, ...)` as a dependency of the install and test steps |

### Why a third layer exists

Clippy and clang-tidy are good at what can be decided from one expression: a needless clone, a
`std::endl`, a missing `reserve`. They have no notion of "this function is a hot path", so they
cannot say "no allocation here" or "no lock here". Zig has no lint tool at all. And none of them
shares a vocabulary with the others, which matters when one team, or one model, writes all three
languages.

`perf_tidy.py` fills that gap. It is one Python file with no dependencies. It reads Rust, C++ and
Zig, and reports the same rule names in all three. It works on the text: it blanks comments and
strings, finds functions, loops and struct definitions by their brackets, computes struct layouts
from field types, and matches patterns inside those regions.

That design has an honest limit. A text-level tool has no type information, so it works by
convention and can be wrong in both directions. Three mechanisms keep it useful anyway:

- **Hot paths are declared, not guessed.** The strict rules only apply to code you mark.
- **Every exception needs a reason.** An allow without one is itself a finding.
- **Every rule is tested.** For each language there is a fixture that must trigger each rule on the
  expected line and a clean fixture that must trigger nothing.

The annotations are comments, and they are the same in all three languages:

```text
// tidy: hot-file                  every function in this file is a hot path
// tidy: hot                       the next function is a hot path
// tidy: allow(rule) reason        silence `rule` on this line or the next
// tidy: allow-fn(rule) reason     silence `rule` in the next function or type
// tidy: allow-file(rule) reason   silence `rule` in the whole file
```

### Wiring it into each build

Rust runs the linter from `build.rs` and passes the findings to Cargo, which fails the build on any
error. C++ needs one include, which turns on the warning set, clang-tidy on every translation unit,
the linter before every build and link-time optimization. In Zig the lint is a build step that the
install and test steps depend on.

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
// build.rs (copy lint/rust/build.rs)
let output = Command::new("python3")
    .arg(&script)
    .args(["--format", "cargo"])
    .arg(manifest_dir.join("src"))
    .arg(manifest_dir.join("Cargo.toml"))
    .output();
match output {
    // The script prints `cargo::error=...`
    // lines; passing them through is what
    // fails the build.
    Ok(output) => {
        print!("{}", String::from_utf8_lossy(&output.stdout));
    }
    Err(error) => println!(
        "cargo::warning=could not run perf_tidy: {error}"
    ),
}
```

</td>
<td valign="top">

```cmake
# CMakeLists.txt
include(lint/cpp/PerfLint.cmake)

add_library(fundamentals STATIC fundamentals.cpp)
perf_lint(fundamentals)

add_executable(tests tests.cpp)
perf_lint(tests)

# In a separate build directory:
perf_sanitize(tests address)
```

</td>
<td valign="top">

```zig
// build.zig (copy lint/zig/perf_lint.zig)
const perf_lint = @import("perf_lint.zig");

// No tests and no binaries without a clean lint.
const lint = perf_lint.addTo(b, .{
    .paths = &.{ "src", "build.zig" },
});
b.getInstallStep().dependOn(lint);
test_step.dependOn(lint);
```

</td>
</tr>
</table>

### Layout checks at compile time

The kit also has a small layout helper per language, so that a struct's size and padding are
checked by the compiler itself:

<table>
<tr><th>Rust</th><th>C++</th><th>Zig</th></tr>
<tr>
<td valign="top">

```rust
assert_size!(Particle, 64);
assert_no_padding!(Header {
    id: u64,
    length: u32,
    kind: u16,
    flags: u16,
});
assert_cache_aligned!(PaddedCounter);
```

</td>
<td valign="top">

```cpp
PERF_ASSERT_SIZE(Particle, 64);
PERF_ASSERT_NO_PADDING(Header, &Header::id,
                       &Header::length,
                       &Header::kind,
                       &Header::flags);
PERF_ASSERT_CACHE_ALIGNED(PaddedCounter);
```

</td>
<td valign="top">

```zig
comptime {
    layout.assertSize(Particle, 64);
    layout.assertNoPadding(Header);
    layout.assertCacheAligned(PaddedCounter);
}
```

</td>
</tr>
</table>

### The rule catalog

A tick means `perf_tidy.py` enforces the rule in that language and a fixture proves it. Where a cell
names another tool, that tool covers the same ground. A dash means the construct does not exist in
the language. `python3 lint/perf_tidy.py --list-rules` prints this list.

| Topic | Rule | Rust | C++ | Zig |
|---|---|---|---|---|
| 1 | `function-too-long` (70 lines) | ✓ | ✓ | ✓ |
| 1 | `line-too-long` (100 columns) | ✓ | ✓ | ✓ |
| 1 | `recursion` | ✓ | ✓ | ✓ |
| 1 | `dynamic-dispatch-in-hot-path` | ✓ | ✓ | ✓ |
| 2 | `too-many-parameters` (more than 6) | ✓ | ✓ | ✓ |
| 2 | `bool-parameters` | ✓ | ✓ | ✓ |
| 2 | `small-type-by-reference` | clippy | ✓ | the compiler decides |
| 2 | `global-allocator-in-library` | – | – | ✓ |
| 3 | `linked-list` | ✓ | ✓ | ✓ |
| 3 | `nested-growable` | ✓ | ✓ | ✓ |
| 3 | `boxed-elements` | ✓ | ✓ | – |
| 3 | `node-container-in-hot-path` | clippy `disallowed-types` | ✓ | – |
| 3 | `siphash-in-hot-path` | ✓ | – | – |
| 3 | `struct-padding` | ✓ | ✓ and clang-tidy | ✓ |
| 3 | `bool-heavy-struct` | ✓ | ✓ | ✓ |
| 3 | `missing-size-assert` | ✓ | ✓ | ✓ |
| 3 | `arch-sized-field` | ✓ | ✓ | ✓ |
| 4 | `branch-in-hot-loop` | ✓ | ✓ | ✓ |
| 4 | `manual-bit-trick` | ✓ | ✓ | ✓ |
| 4 | `division-in-hot-loop` | ✓ | ✓ | ✓ |
| 5 | `simd-helper-not-inlined` (macerator) | ✓ | – | – |
| 5 | `simd-tail-unhandled` (macerator) | ✓ | – | – |
| 5 | `intrinsics-without-target` | – | ✓ | – |
| 5 | `simd-without-dispatch` | macerator dispatches | ✓ | – |
| 5 | `fixed-vector-width` | – | – | ✓ |
| 5 | `default-prefetch-options` | – | – | ✓ |
| 6 | `float-reduction-single-chain` | ✓ | ✓ | ✓ |
| 6 | `atomic-array-unpadded` | ✓ | ✓ | ✓ |
| 6 | `lock-in-hot-path` | ✓ | ✓ | ✓ |
| 6 | `shared-ownership-in-hot-path` | ✓ | ✓ | – |
| 6 | `unbounded-queue` | ✓ | – | – |
| 6 | `seqcst-unjustified` | ✓ | ✓ | ✓ |
| 7 | `benchmark-without-black-box` | ✓ | ✓ | ✓ |
| 8 | `allocation-in-hot-path` | ✓ | ✓ | ✓ |
| 8 | `allocation-in-loop` | ✓ | ✓ | ✓ |
| 8 | `missing-reserve` | ✓ | clang-tidy | ✓ |
| 10 | `member-accumulator` | the borrow checker | ✓ | ✓ |
| 10 | `large-generic-function` | ✓ | ✓ | ✓ |
| 10 | `inline-always-large` | ✓ | ✓ | ✓ |
| 10 | `float-mode-unjustified` | – | – | ✓ |
| 10 | `native-cpu-in-build`, `fast-math-global` | build files | build files | build files |
| 11 | `release-build-not-tuned`, `warnings-not-strict` | `Cargo.toml` | `CMakeLists.txt` | – |
| 12 | `endl` | – | ✓ and clang-tidy | – |
| 12 | `unbuffered-file-write` | ✓ | – | – |
| 12 | `unbuffered-writer` | – | – | ✓ |
| 12 | `print-in-loop` | ✓ | ✓ | ✓ |
| 12 | `flush-in-loop` | ✓ | ✓ | ✓ |
| 12 | `io-call-in-loop` | ✓ | ✓ | ✓ |
| 13 | `missing-assertion` | ✓ | ✓ | ✓ |
| 13 | `compound-assertion` | ✓ | ✓ | ✓ |
| 13 | `swallowed-error` | ✓ | ✓ | ✓ |
| 13 | `unbounded-loop` | ✓ | ✓ | ✓ |
| 13 | `exception-in-hot-path` | – | ✓ | – |
| 13 | `allow-without-reason` | ✓ | ✓ | ✓ |

That is 56 rules. Topic 9 has no row of its own on purpose: picking a cache-friendly algorithm is a
design decision, and the rules that touch it (`linked-list`, `division-in-hot-loop`,
`default-prefetch-options`) are listed under the topic that owns them.

### Proof that it works

The kit's `verify.sh` runs everything and takes about 80 seconds:

- **The linter's self-test:** 16 fixtures, 124 rule-and-language pairs, every one firing on the
  expected line and nowhere else.
- **The three example projects under their full policy:** clippy with warnings denied, clang-tidy
  and the warning set under both GCC and Clang, `zig fmt` and the linter in the Zig build. All
  tests pass.
- **The gates themselves:** the script copies each project, appends one function with a compound
  assertion, and checks that the Rust, C++ and Zig builds all refuse to complete.

Getting the examples themselves through the policy was instructive. The first run of the linter
over my own example code produced 25 errors in Rust alone; clippy's policy added 68 warnings and
clang-tidy 24 errors. Most were real: compound assertions, functions without a single assertion,
unchecked return values, an uninitialized variable. The deliberate "before" examples are marked
with allows that say so.

### What cannot be enforced

- **Whether you measured.** A linter can check that a benchmark hides its inputs, not that the
  benchmark exists or that anyone ran it.
- **Whether a branch is predictable.** That depends on the data. The rule asks for a comment and
  trusts it.
- **Whether the algorithm fits the hardware.** Topic 9 stays a matter of knowledge.
- **Whether a lifetime grouping is right.** The linter sees an allocation on a hot path; it cannot
  see that an arena would have been the answer.
- **Semantics.** The C++ `member-accumulator` rule recognizes members by `this->`, a trailing
  underscore or an `m_` prefix. Code that uses none of these conventions passes unnoticed.

One clippy lint is switched off on purpose: `suboptimal_flops` recommends `mul_add` everywhere,
which the assembly section shows is a library call on targets without FMA.

## Skills: teaching the model the same rules

**The linter catches a violation after the code is written. A skill prevents it from being
written.** A skill is a short instruction file that the model loads when a task matches its
description. The kit has one per language, and each encodes this article as a procedure rather
than as reading material.

| Skill | Loads when | Language-specific content |
|---|---|---|
| `rust-performance-fundamentals` | Rust work where performance matters, a new crate, or a review | macerator kernel template and its two traps, `bumpalo` arenas, the clippy policy, `build.rs` gate, when `unsafe` is justified |
| `cpp-performance-fundamentals` | C++ work where performance matters, a new target, or a review | Intrinsics with `target` attributes and dispatch, `pmr` arenas, release-mode `CHECK`, sanitizers, the clang-tidy policy, `PerfLint.cmake` |
| `zig-performance-fundamentals` | Zig work where performance matters, a new project, or a review | `@Vector` kernels, the missing vectorizer in 0.16 and 0.17, `MultiArrayList`, explicit allocators and writers, the build-step gate |

All three share one structure, so a team that uses more than one language sees the same procedure
three times.

1. **A working order of eight steps.** Find the hot path and state a budget; design the data;
   design the API layers and the memory plan; write the obvious loop and state the facts the
   compiler lacks; remove branches, then vectorize, then parallelize; add assertions and a
   differential test; measure; run the gates. The order matters, because each step assumes the
   previous one. A model left to itself starts at step five.
2. **The rules, numbered by topic** (A for API and clean code, D for data, B for branches, S for
   SIMD, P for parallelism, M for memory and I/O, C for the compiler, K for correctness). Each rule
   is one or two lines with the idiom spelled in that language, so the model has something to copy
   rather than something to interpret.
3. **A measurement protocol** with a benchmark harness that hides inputs and outputs, and the
   instruction to read the assembly before explaining a surprising number.
4. **Build-time enforcement**: how to wire the gates into a new project, with the policy inline for
   the case where the kit is not in the repository.
5. **A checklist to run before reporting done**, ending with: state what was measured, on what
   data, and what could not be verified.

### How the skill and the linter work together

The two are deliberately written against each other. The skill tells the model to mark hot code
with `// tidy: hot`, which is what switches the strict lint rules on. The linter's rule names
appear in the skill, so when a build fails with `[allocation-in-hot-path]` the model is reading a
term it has already been given a fix for. And both demand a written reason for every exception,
which is the part a reviewer actually reads.

A prompt that uses the pair can stay short:

```text
Use rust-performance-fundamentals. Add a function that counts the lines in a byte
buffer. It runs on every request over buffers of 4 KiB to 4 MiB. Report ns per byte
before and after against the obvious version.
```

The skill supplies the rest: the layered signature, the macerator kernel with its tail, the
differential test over every length, the hidden-input benchmark and the gate run.

### What a skill does not do

A skill is guidance, and a model can drift from guidance in a long session. That is why the gates
exist, and why they run in the build rather than in the prompt. Use the skill to get the code right
the first time, and the build to prove that it stayed right.

## The kit

Everything measured or quoted above ships with the article as one archive.

| Path | Contents |
|---|---|
| `examples/rust`, `examples/cpp`, `examples/zig` | One file per topic in each language, with tests. The same algorithms, data, seeds and sizes in all three. |
| `examples/bench-all.sh`, `examples/summarize.py` | Builds every toolchain for the same target, runs the suite in interleaved rounds, and prints the table. |
| `lint/perf_tidy.py`, `lint/test_perf_tidy.py`, `lint/fixtures/` | The cross-language linter, its self-test, and a triggering and a clean fixture per language. |
| `lint/rust`, `lint/cpp`, `lint/zig` | Per-language policy and wiring: clippy tables and `build.rs`; `.clang-tidy` and `PerfLint.cmake`; `perf_lint.zig`. A layout helper for each. |
| `skills/` | The three skills. |
| `article/`, `tools/build_article.py` | The prose of this article and the script that inserts the code from the tested files. |
| `tools/` | `looptext.py` and `asmstat.py`, for reading inner loops out of assembly files. |
| `verify.sh` | Runs all of the above, including the proof that each build gate refuses a broken rule. |

## Resources

**1. Clean code**

- *Clean Code* by Robert C. Martin (book, no free version)
- Counterpoint: [Clean Code, Horrible Performance](https://www.computerenhance.com/p/clean-code-horrible-performance)

**2. API design**

- [Designing and Evaluating Reusable Components](https://caseymuratori.com/blog_0024): the write-up of Casey Muratori's 2004 lecture
- [Semantic Compression](https://caseymuratori.com/blog_0015)

**3. Data-oriented design**

- [Data-Oriented Design](https://www.dataorienteddesign.com/dodbook/) by Richard Fabian: the web edition is free
- [Mike Acton's CppCon 2014 talk](https://youtu.be/rX0ItVEVjHc)

**4. Branchless**

- [Algorithmica: Branchless Programming](https://en.algorithmica.org/hpc/pipelining/branchless/)
- [Bit Twiddling Hacks](https://graphics.stanford.edu/~seander/bithacks.html)

**5. SIMD**

- [Algorithmica: SIMD](https://en.algorithmica.org/hpc/simd/)
- [Designing a SIMD Algorithm from Scratch](https://mcyoung.xyz/2023/11/27/simd-base64/)
- [Intel Intrinsics Guide](https://www.intel.com/content/www/us/en/docs/intrinsics-guide/index.html)
- [macerator](https://crates.io/crates/macerator), the Rust SIMD crate used in the examples

**6. Parallelism**

- [Rust Atomics and Locks](https://marabos.nl/atomics/)
- [Is Parallel Programming Hard, And, If So, What Can You Do About It?](https://www.kernel.org/pub/linux/kernel/people/paulmck/perfbook/perfbook.html)
- [Preshing: An Introduction to Lock-Free Programming](https://preshing.com/20120612/an-introduction-to-lock-free-programming/)
- [Parallelizing the Naughty Dog Engine Using Fibers](https://www.gdcvault.com/play/1022186/Parallelizing-the-Naughty-Dog-Engine) (GDC 2015, free to watch)

**7. Measurement**

- [Performance Analysis and Tuning on Modern CPUs](https://github.com/dendibakh/perf-book): the PDF is free
- [Performance-Aware Programming](https://www.computerenhance.com/) (paid course)

**8. Allocation**

- [Untangling Lifetimes: The Arena Allocator](https://www.rfleury.com/p/untangling-lifetimes-the-arena-allocator)
- [Memory Allocation Strategies](https://www.gingerbill.org/series/memory-allocation-strategies/)
- [Handles are the better pointers](https://floooh.github.io/2018/06/17/handles-vs-pointers.html)

**9. Hardware-aware algorithms**

- [Algorithms for Modern Hardware](https://en.algorithmica.org/hpc/)
- [What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf)

**10. Working with the compiler**

- [Advent of Compiler Optimisations 2025](https://xania.org/AoCO2025-archive): 25 daily posts by Matt Godbolt, one optimization each
- [Agner Fog's optimization manuals](https://www.agner.org/optimize/)

**11. Binary size**

- [min-sized-rust](https://github.com/johnthagen/min-sized-rust)
- [Bloaty](https://github.com/google/bloaty)
- [A Whirlwind Tutorial on Creating Really Teensy ELF Executables](https://www.muppetlabs.com/~breadbox/software/tiny/teensy.html)

**12. I/O and system calls**

- [Lord of the io_uring](https://unixism.net/loti/)
- [Systems Performance](https://www.brendangregg.com/systems-performance-2nd-edition-book.html) by Brendan Gregg (book)

**13. Correctness tooling**

- [Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md): safety first, then performance, then developer experience
- [Sanitizers wiki](https://github.com/google/sanitizers/wiki)
- [libFuzzer](https://llvm.org/docs/LibFuzzer.html)
