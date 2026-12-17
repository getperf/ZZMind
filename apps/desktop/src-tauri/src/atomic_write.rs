// Atomic writes: every file the app writes, the user's maps first, goes through here. It
// knows nothing of where the file is (Documents, OneDrive, an Obsidian vault): the same steps keep
// a file whole in all of them.

use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

/// Tries of the final rename, for a file held open for a moment (OneDrive, a virus scanner, Obsidian).
const RENAME_TRIES: u32 = 5;
const RENAME_WAIT: Duration = Duration::from_millis(40);

/// The temporary file beside `target`. A leading dot keeps it out of Obsidian, git and Unix
/// listings; one fixed name per file means a leftover from a crash is written over next time.
pub fn temp_path(target: &Path) -> PathBuf {
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    target.with_file_name(format!(".{name}.zzmind-tmp"))
}

/// Writes `bytes` to `path` so that a crash or a power cut leaves either the old file or the new
/// one, never a part: into a temporary file in the same folder, flushed to disk, then renamed over.
/// A link is written through to its file. The file keeps its creation time (Explorer, Obsidian's
/// created order), which a rename would otherwise reset. On failure the old file is left as it was.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let target = resolve_link(path)?;
    let created = fs::metadata(&target).and_then(|m| m.created()).ok();
    let temp = temp_path(&target);
    let result = write_synced(&temp, bytes).and_then(|()| rename_retrying(&temp, &target));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
        return result;
    }
    if let Some(created) = created {
        // Best effort: the content is safe already, only the date would be new.
        let _ = keep_created(&target, created);
    }
    Ok(())
}

fn resolve_link(path: &Path) -> io::Result<PathBuf> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => fs::canonicalize(path),
        _ => Ok(path.to_path_buf()),
    }
}

fn write_synced(temp: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = fs::File::create(temp)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Sharing violation (32) and lock violation (33) on Windows, besides access denied.
fn is_transient(error: &io::Error) -> bool {
    error.kind() == io::ErrorKind::PermissionDenied || matches!(error.raw_os_error(), Some(32 | 33))
}

fn rename_retrying(from: &Path, to: &Path) -> io::Result<()> {
    let mut tries = 1;
    loop {
        match fs::rename(from, to) {
            Err(e) if tries < RENAME_TRIES && is_transient(&e) => {
                tries += 1;
                thread::sleep(RENAME_WAIT);
            }
            result => return result,
        }
    }
}

#[cfg(windows)]
fn keep_created(path: &Path, created: std::time::SystemTime) -> io::Result<()> {
    use std::os::windows::fs::FileTimesExt;
    let file = fs::File::options().write(true).open(path)?;
    file.set_times(fs::FileTimes::new().set_created(created))
}

#[cfg(not(windows))]
fn keep_created(_path: &Path, _created: std::time::SystemTime) -> io::Result<()> {
    // Linux keeps no settable creation time; macOS keeps it on rename-free paths only. Left as is.
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static NEXT: AtomicU32 = AtomicU32::new(0);

    /// A fresh folder for one test, removed when dropped.
    struct Folder(PathBuf);
    impl Folder {
        fn new() -> Self {
            let n = NEXT.fetch_add(1, Ordering::SeqCst);
            let dir = std::env::temp_dir().join(format!("zzmind-atomic-{}-{n}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Folder(dir)
        }
        fn file(&self, name: &str) -> PathBuf {
            self.0.join(name)
        }
        fn names(&self) -> Vec<String> {
            let mut names: Vec<String> = fs::read_dir(&self.0)
                .unwrap()
                .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
                .collect();
            names.sort();
            names
        }
    }
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn writes_a_new_file_and_leaves_no_temporary_file() {
        let dir = Folder::new();
        let map = dir.file("map.md");
        write_atomic(&map, "日本語".as_bytes()).unwrap();
        assert_eq!(fs::read_to_string(&map).unwrap(), "日本語");
        assert_eq!(dir.names(), vec!["map.md"]);
    }

    #[test]
    fn replaces_a_file_and_keeps_its_creation_time() {
        let dir = Folder::new();
        let map = dir.file("map.md");
        fs::write(&map, "v1").unwrap();
        let created = fs::metadata(&map).unwrap().created().unwrap();
        thread::sleep(Duration::from_millis(50));
        write_atomic(&map, b"v2").unwrap();
        assert_eq!(fs::read_to_string(&map).unwrap(), "v2");
        assert_eq!(dir.names(), vec!["map.md"]);
        if cfg!(windows) {
            assert_eq!(fs::metadata(&map).unwrap().created().unwrap(), created);
        }
    }

    #[test]
    fn writes_over_a_temporary_file_left_by_a_crash() {
        let dir = Folder::new();
        let map = dir.file("map.md");
        fs::write(&map, "v1").unwrap();
        fs::write(temp_path(&map), "half a wri").unwrap();
        write_atomic(&map, b"v2").unwrap();
        assert_eq!(fs::read_to_string(&map).unwrap(), "v2");
        assert_eq!(dir.names(), vec!["map.md"]);
    }

    #[test]
    fn fails_without_a_folder_and_leaves_nothing() {
        let dir = Folder::new();
        let map = dir.file("missing").join("map.md");
        assert!(write_atomic(&map, b"v1").is_err());
        assert!(dir.names().is_empty());
    }

    #[test]
    fn writes_through_a_link_to_its_file() {
        let dir = Folder::new();
        let real = dir.file("real.md");
        let link = dir.file("link.md");
        fs::write(&real, "v1").unwrap();
        #[cfg(windows)]
        let made = std::os::windows::fs::symlink_file(&real, &link);
        #[cfg(unix)]
        let made = std::os::unix::fs::symlink(&real, &link);
        if made.is_err() {
            return; // Windows without developer mode may not make links: nothing to check.
        }
        write_atomic(&link, b"v2").unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(fs::read_to_string(&real).unwrap(), "v2");
        assert_eq!(dir.names(), vec!["link.md", "real.md"]);
    }

    /// Opens `path` the way a program that holds it does: no one may delete or replace it meanwhile.
    #[cfg(windows)]
    fn hold(path: &Path) -> fs::File {
        use std::os::windows::fs::OpenOptionsExt;
        fs::File::options().read(true).share_mode(1 /* FILE_SHARE_READ */).open(path).unwrap()
    }

    #[cfg(windows)]
    #[test]
    fn waits_for_a_file_held_for_a_moment() {
        let dir = Folder::new();
        let map = dir.file("map.md");
        fs::write(&map, "v1").unwrap();
        let held = hold(&map);
        let release = thread::spawn(move || {
            thread::sleep(Duration::from_millis(60));
            drop(held);
        });
        write_atomic(&map, b"v2").unwrap();
        release.join().unwrap();
        assert_eq!(fs::read_to_string(&map).unwrap(), "v2");
        assert_eq!(dir.names(), vec!["map.md"]);
    }

    #[cfg(windows)]
    #[test]
    fn gives_up_on_a_file_held_too_long_and_keeps_the_old_one() {
        let dir = Folder::new();
        let map = dir.file("map.md");
        fs::write(&map, "v1").unwrap();
        let held = hold(&map);
        assert!(write_atomic(&map, b"v2").is_err());
        drop(held);
        assert_eq!(fs::read_to_string(&map).unwrap(), "v1");
        assert_eq!(dir.names(), vec!["map.md"]);
    }
}
