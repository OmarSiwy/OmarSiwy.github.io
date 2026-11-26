//! Topic 12: I/O and system calls. Cross the kernel boundary in batches.

use std::fs::File;
use std::io::{self, BufWriter, Write};

// snip:unbuffered
/// Every `writeln!` on a bare `File` is at least one `write` system call.
///
/// # Errors
/// Returns the first error reported by the operating system.
// tidy: allow-fn(unbuffered-file-write) the "before" half of the example
pub fn write_lines_unbuffered(mut file: File, count: u32) -> io::Result<()> {
    for i in 0..count {
        writeln!(file, "{i}")?;
    }
    Ok(())
}
// endsnip

// snip:buffered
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
// endsnip

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_write_the_same_bytes() {
        let dir = std::env::temp_dir();
        let a = dir.join(format!("fundamentals-io-a-{}", std::process::id()));
        let b = dir.join(format!("fundamentals-io-b-{}", std::process::id()));
        write_lines_unbuffered(File::create(&a).unwrap(), 1000).unwrap();
        write_lines(File::create(&b).unwrap(), 1000).unwrap();
        let left = std::fs::read(&a).unwrap();
        let right = std::fs::read(&b).unwrap();
        std::fs::remove_file(&a).unwrap();
        std::fs::remove_file(&b).unwrap();
        assert_eq!(left, right);
        assert!(left.ends_with(b"999\n"));
    }
}
