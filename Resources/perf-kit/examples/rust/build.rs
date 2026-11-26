//! Build-time enforcement: runs perf_tidy.py over `src/` before the crate
//! compiles and turns each finding into a Cargo error or warning.
//!
//! Copy to the crate root as `build.rs`. Set `PERF_TIDY` to the script's path
//! if it is not at the default location, or to `off` to skip the check.

use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo::rerun-if-changed=src");
    println!("cargo::rerun-if-changed=Cargo.toml");
    println!("cargo::rerun-if-env-changed=PERF_TIDY");

    let manifest_dir = PathBuf::from(env("CARGO_MANIFEST_DIR"));
    let script = match std::env::var("PERF_TIDY") {
        Ok(value) if value == "off" => return,
        Ok(value) => PathBuf::from(value),
        Err(_) => manifest_dir.join("../../lint/perf_tidy.py"),
    };
    if !script.exists() {
        println!(
            "cargo::warning=perf_tidy.py not found at {}",
            script.display()
        );
        return;
    }

    let output = Command::new("python3")
        .arg(&script)
        .args(["--format", "cargo"])
        .arg(manifest_dir.join("src"))
        .arg(manifest_dir.join("Cargo.toml"))
        .output();
    match output {
        // The script prints `cargo::error=...` and `cargo::warning=...` lines;
        // passing them through is what fails the build.
        Ok(output) => print!("{}", String::from_utf8_lossy(&output.stdout)),
        Err(error) => println!("cargo::warning=could not run python3 for perf_tidy: {error}"),
    }
}

fn env(name: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| panic!("{name} is set by Cargo"))
}
