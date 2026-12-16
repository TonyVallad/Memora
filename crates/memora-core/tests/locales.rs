//! Every locale must define exactly the same messages as English.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

const LOCALES: &[&str] = &["en", "fr", "es", "it"];

fn locales_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../locales")
}

fn message_ids(locale: &str) -> BTreeSet<String> {
    let path = locales_dir().join(locale).join("main.ftl");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", path.display()));
    text.lines()
        .filter(|line| line.starts_with(|c: char| c.is_ascii_lowercase()))
        .filter_map(|line| line.split_once('='))
        .map(|(id, _)| id.trim().to_owned())
        .collect()
}

#[test]
fn all_locales_have_the_same_messages() {
    let reference = message_ids("en");
    assert!(!reference.is_empty(), "no messages found in en/main.ftl");

    for locale in &LOCALES[1..] {
        let ids = message_ids(locale);
        let missing: Vec<_> = reference.difference(&ids).collect();
        let extra: Vec<_> = ids.difference(&reference).collect();
        assert!(
            missing.is_empty() && extra.is_empty(),
            "locale {locale}: missing {missing:?}, extra {extra:?}"
        );
    }
}
