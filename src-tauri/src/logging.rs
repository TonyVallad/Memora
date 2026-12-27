//! Writes the same log lines to the console and to a file that survives the next start.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

use tracing::Level;
use tracing_subscriber::fmt::MakeWriter;

const LOG_FILE: &str = "memora.log";
const PREVIOUS_LOG: &str = "memora.prev.log";
const LOG_LIMIT: u64 = 5 * 1024 * 1024;

pub fn init(log_dir: Option<&Path>) {
    let level = if cfg!(debug_assertions) {
        Level::DEBUG
    } else {
        Level::INFO
    };
    let file = log_dir.and_then(|dir| match open_log(dir) {
        Ok(file) => Some(file),
        Err(error) => {
            eprintln!("could not open the log file in {}: {error}", dir.display());
            None
        }
    });
    let writers = LogWriters {
        file: file.map(|file| Arc::new(Mutex::new(file))),
    };
    tracing_subscriber::fmt()
        .with_max_level(level)
        .with_ansi(false)
        .with_writer(writers)
        .init();
    if let Some(dir) = log_dir {
        tracing::info!(path = %dir.join(LOG_FILE).display(), "log file");
    }
}

fn open_log(dir: &Path) -> io::Result<File> {
    fs::create_dir_all(dir)?;
    let path = dir.join(LOG_FILE);
    rotate_if_large(&path, &dir.join(PREVIOUS_LOG))?;
    OpenOptions::new().create(true).append(true).open(path)
}

fn rotate_if_large(path: &Path, previous: &Path) -> io::Result<()> {
    let Ok(metadata) = path.metadata() else {
        return Ok(());
    };
    if metadata.len() <= LOG_LIMIT {
        return Ok(());
    }
    let _ = fs::remove_file(previous);
    fs::rename(path, previous)
}

#[derive(Clone)]
struct LogWriters {
    file: Option<Arc<Mutex<File>>>,
}

impl<'a> MakeWriter<'a> for LogWriters {
    type Writer = TeeWriter;

    fn make_writer(&'a self) -> Self::Writer {
        TeeWriter {
            file: self.file.clone(),
        }
    }
}

struct TeeWriter {
    file: Option<Arc<Mutex<File>>>,
}

impl Write for TeeWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let _ = io::stdout().write_all(buf);
        if let Some(file) = &self.file
            && let Ok(mut file) = file.lock()
        {
            let _ = file.write_all(buf);
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        let _ = io::stdout().flush();
        if let Some(file) = &self.file
            && let Ok(mut file) = file.lock()
        {
            let _ = file.flush();
        }
        Ok(())
    }
}
