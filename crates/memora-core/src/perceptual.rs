//! Difference hash (dHash) of a picture's pixels.
//!
//! It notices near-duplicates: a resized or recompressed copy, or a colorization of the same
//! scan. The same pixels always produce the same hash, so no seed is involved.

use image::DynamicImage;
use image::imageops::FilterType;
use image::metadata::Orientation;

/// At or below this Hamming distance, an import is offered as a version of an existing picture.
pub const NEAR_DUPLICATE_MAX: u32 = 10;

/// 64-bit hash. Bit `y * 8 + x` is set when the pixel at `(x, y)` is brighter than `(x + 1, y)`
/// of the image scaled to 9×8.
pub fn dhash(image: &DynamicImage, orientation: Option<u8>) -> u64 {
    if let Some(orientation) = orientation.and_then(Orientation::from_exif)
        && orientation != Orientation::NoTransforms
    {
        let mut oriented = image.clone();
        oriented.apply_orientation(orientation);
        return hash_pixels(&oriented);
    }
    hash_pixels(image)
}

fn hash_pixels(image: &DynamicImage) -> u64 {
    let small = image.resize_exact(9, 8, FilterType::Triangle).into_luma8();
    let mut hash = 0u64;
    for y in 0..8u32 {
        for x in 0..8u32 {
            let left = small.get_pixel(x, y)[0];
            let right = small.get_pixel(x + 1, y)[0];
            if left > right {
                hash |= 1 << (y * 8 + x);
            }
        }
    }
    hash
}

pub fn hamming(left: u64, right: u64) -> u32 {
    (left ^ right).count_ones()
}

pub fn format_hash(hash: u64) -> String {
    format!("{hash:016x}")
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage};

    use super::*;

    fn gradient(shift: u32) -> DynamicImage {
        let mut image = RgbImage::new(32, 32);
        for (x, y, pixel) in image.enumerate_pixels_mut() {
            let value = ((x + shift) * 8) as u8;
            *pixel = Rgb([value, value, (y * 4) as u8]);
        }
        DynamicImage::ImageRgb8(image)
    }

    #[test]
    fn identical_images_match_and_different_ones_do_not() {
        let image = gradient(0);
        assert_eq!(hamming(dhash(&image, None), dhash(&image, None)), 0);
        assert!(hamming(dhash(&image, None), dhash(&gradient(1), None)) <= NEAR_DUPLICATE_MAX);

        let mut other = RgbImage::new(32, 32);
        for (x, y, pixel) in other.enumerate_pixels_mut() {
            let on = (x / 4 + y / 4).is_multiple_of(2);
            *pixel = Rgb(if on { [250, 250, 250] } else { [5, 5, 5] });
        }
        let distance = hamming(
            dhash(&image, None),
            dhash(&DynamicImage::ImageRgb8(other), None),
        );
        assert!(distance > NEAR_DUPLICATE_MAX, "distance {distance}");
    }
}
