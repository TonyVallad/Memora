//! Progress for work that rewrites many picture files on the calling thread.
//!
//! The desktop shell installs a listener around a command. With no listener, reports do nothing,
//! so library code can call [`report`] without knowing whether anyone is watching.

use std::cell::RefCell;

use crate::Result;

type ProgressHook = Box<dyn FnMut(u32, u32)>;

thread_local! {
    static HOOK: RefCell<Option<ProgressHook>> = const { RefCell::new(None) };
}

/// Runs `body` while [`report`] calls `on_progress` with `(processed, total)`.
pub fn listen<T>(on_progress: impl FnMut(u32, u32) + 'static, body: impl FnOnce() -> T) -> T {
    struct Restore(Option<ProgressHook>);
    impl Drop for Restore {
        fn drop(&mut self) {
            let previous = self.0.take();
            HOOK.with(|slot| *slot.borrow_mut() = previous);
        }
    }

    let previous = HOOK.with(|slot| slot.borrow_mut().replace(Box::new(on_progress)));
    let _restore = Restore(previous);
    body()
}

/// Tells the current listener that `processed` of `total` items are done.
pub fn report(processed: u32, total: u32) {
    HOOK.with(|slot| {
        if let Some(hook) = slot.borrow_mut().as_mut() {
            hook(processed, total);
        }
    });
}

/// Runs `step` for every item, reporting progress from zero through `items.len()`.
pub fn each<T>(items: &[T], mut step: impl FnMut(&T) -> Result<()>) -> Result<()> {
    let total = u32::try_from(items.len()).unwrap_or(u32::MAX);
    if total == 0 {
        return Ok(());
    }
    tracing::debug!(pictures = items.len(), "rewriting picture files");
    report(0, total);
    for (index, item) in items.iter().enumerate() {
        step(item)?;
        report(u32::try_from(index + 1).unwrap_or(total), total);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::*;

    #[test]
    fn each_reports_the_start_and_every_item() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let record = Arc::clone(&seen);
        let result = listen(
            move |done, total| record.lock().unwrap().push((done, total)),
            || {
                each(&[10, 20], |value| {
                    assert!(*value > 0);
                    Ok(())
                })
            },
        );
        assert!(result.is_ok());
        assert_eq!(*seen.lock().unwrap(), vec![(0, 2), (1, 2), (2, 2)]);
    }

    #[test]
    fn reports_do_nothing_without_a_listener() {
        each(&[1], |_| Ok(())).unwrap();
    }
}
