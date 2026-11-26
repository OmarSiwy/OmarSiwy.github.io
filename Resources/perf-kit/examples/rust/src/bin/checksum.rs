//! Tiny CLI used to compare binary sizes across build profiles.

use std::io::{self, Read, Write};

fn main() -> io::Result<()> {
    let mut input = Vec::new();
    io::stdin().read_to_end(&mut input)?;
    let checksum = fundamentals::t11_binary_size::checksum(&input);
    writeln!(io::stdout().lock(), "{checksum:08x}")
}
