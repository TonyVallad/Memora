//! Prints the date Memora reads from real video files, to check the metadata
//! extraction by eye against the camera date.
//!
//! Ignored by default. Run with a folder of videos:
//! `MEMORA_REAL_VIDEOS=/path/to/folder cargo test -p memora-core --test real_videos -- --ignored --nocapture`

use memora_core::video;

#[test]
#[ignore = "needs MEMORA_REAL_VIDEOS"]
fn video_dates_come_from_file_metadata() {
    let Ok(folder) = std::env::var("MEMORA_REAL_VIDEOS") else {
        panic!("set MEMORA_REAL_VIDEOS to a folder of videos");
    };
    let mut checked = 0;
    for entry in std::fs::read_dir(&folder).unwrap().flatten() {
        let path = entry.path();
        if !video::has_video_extension(&path) {
            continue;
        }
        let (date, time) = video::video_taken(&path);
        println!("{}: date={date:?} time={time:?}", path.display());
        checked += 1;
    }
    assert!(checked > 0, "no videos found in {folder}");
}
