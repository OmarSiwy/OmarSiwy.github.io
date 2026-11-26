//! Topic 2: API design. One job (hex encoding) offered at three granularities.
//! Each layer is built from the one below, and the caller may enter at any of them.

// snip:layers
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
#[must_use]
pub fn encode(src: &[u8]) -> String {
    let mut out = Vec::with_capacity(src.len() * 2);
    encode_append(src, &mut out);
    String::from_utf8(out).expect("hex digits are ASCII")
}
// endsnip

// snip:usage
/// A hot caller enters at layer 1: one buffer for the whole batch.
pub fn encode_lines(ids: &[[u8; 16]], out: &mut Vec<u8>) {
    out.clear();
    out.reserve(ids.len() * 33);
    for id in ids {
        encode_append(id, out);
        out.push(b'\n');
    }
}
// endsnip

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layers_agree() {
        let bytes = [0x00, 0x7f, 0x80, 0xff, 0x1a];
        assert_eq!(encode(&bytes), "007f80ff1a");
        let mut fixed = [0u8; 10];
        encode_into(&bytes, &mut fixed);
        assert_eq!(&fixed, b"007f80ff1a");
        let mut reused = b"x".to_vec();
        encode_append(&bytes, &mut reused);
        assert_eq!(reused, b"x007f80ff1a");
    }

    #[test]
    fn batch_reuses_one_buffer() {
        let ids = [[0xabu8; 16]; 3];
        let mut out = Vec::new();
        encode_lines(&ids, &mut out);
        let capacity = out.capacity();
        encode_lines(&ids, &mut out);
        assert_eq!(out.capacity(), capacity);
        assert_eq!(out.len(), 3 * 33);
    }
}
