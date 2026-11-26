//! Topic 3: data-oriented design. Lay the data out for the loop that reads it.

// snip:aos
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
// endsnip

// snip:soa
/// Struct of arrays: the hot loop streams through 16 bytes per particle.
#[derive(Default)]
pub struct Particles {
    pub x: Vec<f32>,
    pub y: Vec<f32>,
    pub vx: Vec<f32>,
    pub vy: Vec<f32>,
    pub cold: Vec<ParticleInfo>, // name, color, timestamps: rarely read
}

// tidy: hot
pub fn integrate_soa(p: &mut Particles, dt: f32) {
    for (x, &vx) in p.x.iter_mut().zip(&p.vx) {
        *x += vx * dt;
    }
    for (y, &vy) in p.y.iter_mut().zip(&p.vy) {
        *y += vy * dt;
    }
}
// endsnip

#[derive(Clone, Copy)]
pub struct ParticleInfo {
    pub color: [u8; 4],
    pub name: [u8; 28],
    pub spawned_at: u64,
    pub flags: u64,
}

// snip:existence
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
// endsnip

// snip:padding
/// Declaration order is layout order under `repr(C)`, as in C and C++.
// tidy: allow-fn(struct-padding) the "before" half of the example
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
// endsnip

impl Particles {
    pub fn push(&mut self, p: &Particle) {
        self.x.push(p.x);
        self.y.push(p.y);
        self.vx.push(p.vx);
        self.vy.push(p.vy);
        self.cold.push(ParticleInfo {
            color: p.color,
            name: p.name,
            spawned_at: p.spawned_at,
            flags: p.flags,
        });
    }

    #[must_use]
    pub const fn len(&self) -> usize {
        self.x.len()
    }

    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.x.is_empty()
    }
}

#[must_use]
pub fn make_particles(count: usize, seed: u64) -> Vec<Particle> {
    let mut rng = crate::Rng(seed);
    (0..count)
        .map(|i| Particle {
            x: rng.below(1000) as f32,
            y: rng.below(1000) as f32,
            vx: rng.below(16) as f32,
            vy: rng.below(16) as f32,
            color: [1, 2, 3, 4],
            name: [b'p'; 28],
            spawned_at: i as u64,
            flags: 0,
        })
        .collect()
}

#[cfg(test)]
#[allow(clippy::float_cmp, reason = "the variants must agree bit for bit")]
mod tests {
    use super::*;

    #[test]
    fn both_layouts_agree() {
        let mut aos = make_particles(1000, 7);
        let mut soa = Particles::default();
        for p in &aos {
            soa.push(p);
        }
        integrate_aos(&mut aos, 0.5);
        integrate_soa(&mut soa, 0.5);
        for (i, p) in aos.iter().enumerate() {
            assert_eq!(p.x, soa.x[i]);
            assert_eq!(p.y, soa.y[i]);
        }
    }

    #[test]
    fn kill_keeps_arrays_dense() {
        let aos = make_particles(4, 9);
        let mut soa = Particles::default();
        for p in &aos {
            soa.push(p);
        }
        let last_x = soa.x[3];
        soa.kill(1);
        assert_eq!(soa.len(), 3);
        assert_eq!(soa.x[1], last_x);
        assert_eq!(soa.cold.len(), 3);
    }
}
