//! Downloads the bundled face models into OUT_DIR so they can be embedded.
//!
//! A copy is kept in `.models/` so the next build does not download them again.
//! Checksums are pinned to the OpenCV Zoo files named below.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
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
    prepare_gazetteer();
    println!("cargo:rerun-if-changed=build.rs");
}

/// GeoNames towns and cities of 1,000 people or more, plus region and country names.
/// The files are cached in `.geo/` (gitignored). The compiled list is offline place lookup.
/// GeoNames data is CC BY 4.0. `cities1000` also keeps seats of an administrative division.
const CITIES_DUMP: &str = "cities1000";

fn prepare_gazetteer() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let cache = manifest.join(".geo");
    let out = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    fs::create_dir_all(&cache).unwrap();

    let cities_zip = cache.join(format!("{CITIES_DUMP}.zip"));
    let cities_txt = cache.join(format!("{CITIES_DUMP}.txt"));
    let admin1 = cache.join("admin1CodesASCII.txt");
    let countries = cache.join("countryInfo.txt");

    if !cities_txt.exists() {
        if !cities_zip.exists() {
            download(
                &format!("https://download.geonames.org/export/dump/{CITIES_DUMP}.zip"),
                &cities_zip,
            );
        }
        extract_zip(&cities_zip, &cache);
        if !cities_txt.exists() {
            panic!("{CITIES_DUMP}.txt was not in the GeoNames archive");
        }
    }
    if !admin1.exists() {
        download(
            "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
            &admin1,
        );
    }
    if !countries.exists() {
        download(
            "https://download.geonames.org/export/dump/countryInfo.txt",
            &countries,
        );
    }

    let tsv = out.join("gazetteer.tsv");
    let count = write_gazetteer(&cities_txt, &admin1, &countries, &tsv);
    if count < 100_000 {
        panic!("gazetteer has only {count} places; {CITIES_DUMP} should have far more");
    }
    println!(
        "cargo:rustc-env=MEMORA_GAZETTEER={}",
        tsv.to_string_lossy().replace('\\', "/")
    );
    println!("cargo:rerun-if-changed={}", cities_txt.display());
    println!("cargo:rerun-if-changed={}", admin1.display());
    println!("cargo:rerun-if-changed={}", countries.display());
}

/// Opens the GeoNames zip. `unzip` is used first. Windows `tar` can also open a zip;
/// GNU tar, which Linux CI has, cannot, so a failed `tar` must not be the only attempt.
fn extract_zip(zip: &Path, dir: &Path) {
    if unzip(zip, dir) || tar_extract(zip, dir) {
        return;
    }
    let _ = fs::remove_file(zip);
    panic!(
        "could not unpack {}. Install unzip, or use a tar that opens zip files.",
        zip.display()
    );
}

fn unzip(zip: &Path, dir: &Path) -> bool {
    match Command::new("unzip")
        .args(["-o", "-q"])
        .arg(zip)
        .arg("-d")
        .arg(dir)
        .status()
    {
        Ok(status) => status.success(),
        Err(_) => false,
    }
}

fn tar_extract(zip: &Path, dir: &Path) -> bool {
    match Command::new("tar")
        .args(["-xf"])
        .arg(zip)
        .arg("-C")
        .arg(dir)
        .status()
    {
        Ok(status) => status.success(),
        Err(_) => false,
    }
}

fn write_gazetteer(cities: &Path, admin1: &Path, countries: &Path, dest: &Path) -> usize {
    let regions = load_table(admin1, false);
    let country_names = load_table(countries, true);
    let text =
        fs::read_to_string(cities).unwrap_or_else(|e| panic!("reading {}: {e}", cities.display()));
    let mut out = String::new();
    let mut count = 0usize;
    for line in text.lines() {
        let fields: Vec<&str> = line.split('\t').collect();
        if fields.len() < 15 {
            continue;
        }
        let name = clean(fields[1]);
        if name.is_empty() || fields[4].parse::<f64>().is_err() || fields[5].parse::<f64>().is_err()
        {
            continue;
        }
        let ascii = clean(fields[2]);
        let country_code = fields[8];
        let region = regions
            .get(&format!("{country_code}.{}", fields[10]))
            .map(String::as_str)
            .unwrap_or("");
        let country = country_names
            .get(country_code)
            .map(String::as_str)
            .unwrap_or(country_code);
        let population: u32 = fields[14].parse().unwrap_or(0);
        out.push_str(&name);
        out.push('\t');
        out.push_str(if ascii.is_empty() { &name } else { &ascii });
        out.push('\t');
        out.push_str(region);
        out.push('\t');
        out.push_str(country);
        out.push('\t');
        out.push_str(fields[4]);
        out.push('\t');
        out.push_str(fields[5]);
        out.push('\t');
        out.push_str(&population.to_string());
        out.push('\n');
        count += 1;
    }
    fs::write(dest, out).unwrap_or_else(|e| panic!("writing {}: {e}", dest.display()));
    count
}

fn load_table(path: &Path, countries: bool) -> HashMap<String, String> {
    let text =
        fs::read_to_string(path).unwrap_or_else(|e| panic!("reading {}: {e}", path.display()));
    let mut map = HashMap::new();
    for line in text.lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let fields: Vec<&str> = line.split('\t').collect();
        if countries && fields.len() > 4 {
            map.insert(fields[0].to_owned(), clean(fields[4]));
        } else if !countries && fields.len() > 1 {
            map.insert(fields[0].to_owned(), clean(fields[1]));
        }
    }
    map
}

fn clean(value: &str) -> String {
    value.replace(['\t', '\r', '\n'], " ").trim().to_owned()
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
