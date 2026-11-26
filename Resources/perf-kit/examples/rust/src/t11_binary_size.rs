//! Topic 11: binary size. Pay for the generic shell many times and for the
//! real work once.

// snip:shell
/// Generic shell: one copy per caller type, but each copy is a single call.
pub fn checksum<B: AsRef<[u8]>>(data: B) -> u32 {
    adler32(data.as_ref())
}

/// Non-generic core: compiled exactly once, whoever calls it.
// tidy: hot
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
// endsnip

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_vector() {
        assert_eq!(checksum("Wikipedia"), 0x11E6_0398);
        assert_eq!(checksum(b"Wikipedia"), 0x11E6_0398);
        assert_eq!(checksum([0u8; 0]), 1);
    }

    #[test]
    fn long_input_does_not_overflow() {
        let data = vec![0xffu8; 100_000];
        let (mut a, mut b) = (1u64, 0u64);
        for &byte in &data {
            a = (a + u64::from(byte)) % 65_521;
            b = (b + a) % 65_521;
        }
        assert_eq!(u64::from(checksum(&data)), (b << 16) | a);
    }
}
