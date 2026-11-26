// tidy: hot-file
// Rules that only apply to files marked as hot. Lint fixture; never compiled.

pub struct Edge { // expect: missing-size-assert, arch-sized-field, arch-sized-field
    pub from: usize,
    pub to: usize,
    pub weight: f32,
}
