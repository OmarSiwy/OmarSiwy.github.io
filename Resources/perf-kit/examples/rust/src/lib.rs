//! Examples for "Software Fundamentals for the LLM Era". One module per topic.

pub mod layout;
pub mod t01_clean_code;
pub mod t02_api_design;
pub mod t03_data_oriented;
pub mod t04_branchless;
pub mod t05_simd;
pub mod t06_parallelism;
pub mod t07_measurement;
pub mod t08_allocation;
pub mod t09_hardware_aware;
pub mod t10_compiler;
pub mod t11_binary_size;
pub mod t12_io;
pub mod t13_correctness;

/// Small deterministic generator for tests and benchmarks (SplitMix64).
pub struct Rng(pub u64);

impl Rng {
    pub const fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Uniform in `0..bound`.
    pub fn below(&mut self, bound: u32) -> u32 {
        (((self.next_u64() >> 32) * u64::from(bound)) >> 32) as u32
    }
}
