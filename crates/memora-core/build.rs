//! Downloads the bundled face models into OUT_DIR so they can be embedded.
//!
//! A copy is kept in `.models/` so the next build does not download them again.
//! Checksums are pinned to the OpenCV Zoo files named below.

use std::fs;
use std::path::PathBuf;
use std::process::Command;

struct Model {
    file: &'static str,
    url: &'static str,
    sha256: &'static str,
}

const MODELS: &[Model] = &[
    Model {
        file: "yunet.onnx",
        url: "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    },
    Model {
        file: "sface.onnx",
        url: "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        sha256: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    },
];

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let cache = manifest.join(".models");
    let out = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    fs::create_dir_all(&cache).unwrap();

    for model in MODELS {
        let cached = cache.join(model.file);
        if !cached.exists() {
            download(model.url, &cached);
        }
        let bytes =
            fs::read(&cached).unwrap_or_else(|e| panic!("reading {}: {e}", cached.display()));
        let digest = sha256(&bytes);
        if digest != model.sha256 {
            panic!(
                "{} checksum {digest} does not match {}",
                model.file, model.sha256
            );
        }
        let destination = out.join(model.file);
        fs::write(&destination, bytes).unwrap();
        let key = model.file.trim_end_matches(".onnx").to_uppercase();
        println!(
            "cargo:rustc-env=MEMORA_MODEL_{key}={}",
            destination.to_string_lossy().replace('\\', "/")
        );
        println!("cargo:rerun-if-changed={}", cached.display());
    }
    println!("cargo:rerun-if-changed=build.rs");
}

fn download(url: &str, destination: &std::path::Path) {
    let status = Command::new("curl")
        .args(["-fsSL", "--retry", "3", "-o"])
        .arg(destination)
        .arg(url)
        .status()
        .unwrap_or_else(|e| panic!("curl is required to download face models: {e}"));
    if !status.success() {
        let _ = fs::remove_file(destination);
        panic!("could not download {url}");
    }
}

fn sha256(bytes: &[u8]) -> String {
    use std::io::Write;
    let child = Command::new("sha256sum")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn();
    if let Ok(mut child) = child {
        child.stdin.take().unwrap().write_all(bytes).unwrap();
        let output = child.wait_with_output().unwrap();
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            return text.split_whitespace().next().unwrap_or("").to_owned();
        }
    }
    // Windows does not ship sha256sum. certutil needs a file.
    let file = std::env::temp_dir().join("memora-model-hash");
    fs::write(&file, bytes).unwrap();
    let output = Command::new("certutil")
        .args(["-hashfile"])
        .arg(&file)
        .arg("SHA256")
        .output()
        .expect("sha256sum or certutil is required");
    let _ = fs::remove_file(&file);
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .map(|line| line.trim().replace(' ', ""))
        .find(|line| line.len() == 64 && line.chars().all(|c| c.is_ascii_hexdigit()))
        .unwrap_or_else(|| panic!("could not hash the face model: {text}"))
        .to_lowercase()
}
