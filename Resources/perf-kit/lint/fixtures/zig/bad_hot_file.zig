// tidy: hot-file
// Rules that only apply to files marked as hot. Lint fixture; never compiled.

pub const Edge = struct { // expect: missing-size-assert, arch-sized-field, arch-sized-field
    from: usize,
    to: usize,
    weight: f32,
};
