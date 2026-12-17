// Tauri host: the Rust side owns the dialogs and the file system, the same split as the
// Electron main process. The webview sees the PathBridge of path-bridge.ts and the close question.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod atomic_write;

use atomic_write::write_atomic;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};

#[derive(Serialize)]
struct PathFile {
    path: String,
    name: String,
    text: String,
    mtime: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PathWrite {
    path: Option<String>,
    suggested_name: String,
    text: String,
    expected_mtime: Option<f64>,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Written {
    Done { path: String, name: String, mtime: f64 },
    Changed { changed: bool },
}

/// The folder the save dialog opens in: where the user last opened or saved a map.
#[derive(Default)]
struct LastFolder(Mutex<Option<PathBuf>>);

impl LastFolder {
    fn remember(&self, file: &Path) {
        if let (Some(dir), Ok(mut last)) = (file.parent(), self.0.lock()) {
            *last = Some(dir.to_path_buf());
        }
    }
    fn get(&self) -> Option<PathBuf> {
        self.0.lock().ok().and_then(|last| last.clone())
    }
}

fn mtime_ms(path: &Path) -> Result<f64, String> {
    let modified = fs::metadata(path)
        .and_then(|m| m.modified())
        .map_err(|e| e.to_string())?;
    let since = modified.duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?;
    Ok((since.as_micros() as f64 / 1000.0).floor())
}

fn name_of(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

fn read(path: &Path) -> Result<PathFile, String> {
    Ok(PathFile {
        path: path.to_string_lossy().into_owned(),
        name: name_of(path),
        text: fs::read_to_string(path).map_err(|e| e.to_string())?,
        mtime: mtime_ms(path)?,
    })
}

/// The map file a window starts with: for the first window, the first argument that names one,
/// as `zzmind.exe map.md`; for a window of 新規 or 開く, the path it was opened with.
#[tauri::command]
fn initial_file(
    window: WebviewWindow,
    last: State<'_, LastFolder>,
    windows: State<'_, Windows>,
) -> Result<Option<PathFile>, String> {
    if window.label() != MAIN_WINDOW {
        let path = windows.pending.lock().map_err(|e| e.to_string())?.remove(window.label());
        return path.map(|p| read(Path::new(&p))).transpose();
    }
    let arg = std::env::args().skip(1).find(|a| {
        let lower = a.to_lowercase();
        !a.starts_with('-') && (lower.ends_with(".md") || lower.ends_with(".txt"))
    });
    match arg {
        Some(a) => {
            let path = std::path::absolute(&a).map_err(|e| e.to_string())?;
            last.remember(&path);
            read(&path).map(Some)
        }
        None => Ok(None),
    }
}

#[tauri::command]
async fn pick_open(
    window: WebviewWindow,
    last: State<'_, LastFolder>,
    kind: String,
    filter: String,
) -> Result<Option<PathFile>, String> {
    // The words come from the page: `filter` names the files in the user's language.
    let dialog = window.dialog().file().set_parent(&window);
    // Where the user last opened or saved a map, as the save dialog does.
    let dialog = match last.get() {
        Some(dir) => dialog.set_directory(dir),
        None => dialog,
    };
    let dialog = if kind == "text" {
        dialog.add_filter(filter, &["txt"])
    } else {
        dialog.add_filter(filter, &["md", "txt"])
    };
    match dialog.blocking_pick_file() {
        Some(picked) => {
            let path = picked.into_path().map_err(|e| e.to_string())?;
            if kind != "text" {
                last.remember(&path);
            }
            read(&path).map(Some)
        }
        None => Ok(None),
    }
}

/// A map file dropped on a window from Explorer; None when it is not a file (gone, a folder).
/// The page checks the count and the extension.
#[tauri::command]
fn path_open(last: State<'_, LastFolder>, path: String) -> Result<Option<PathFile>, String> {
    let file = Path::new(&path);
    if !file.is_file() {
        return Ok(None);
    }
    last.remember(file);
    read(file).map(Some)
}

#[tauri::command]
async fn write_map(
    window: WebviewWindow,
    last: State<'_, LastFolder>,
    request: PathWrite,
    filter: String,
) -> Result<Option<Written>, String> {
    let path = match request.path {
        Some(p) => {
            let path = std::path::PathBuf::from(p);
            if let Some(expected) = request.expected_mtime {
                if mtime_ms(&path).ok() != Some(expected) {
                    return Ok(Some(Written::Changed { changed: true }));
                }
            }
            path
        }
        None => {
            // Where the user last opened or saved a map, else Documents: never left to Windows.
            let folder = last.get().or_else(|| window.path().document_dir().ok());
            let dialog = window
                .dialog()
                .file()
                .set_parent(&window)
                .set_file_name(&request.suggested_name)
                .add_filter(filter, &["md"]);
            let dialog = match folder {
                Some(dir) => dialog.set_directory(dir),
                None => dialog,
            };
            let picked = dialog.blocking_save_file();
            match picked {
                Some(p) => p.into_path().map_err(|e| e.to_string())?,
                None => return Ok(None),
            }
        }
    };
    write_atomic(&path, request.text.as_bytes()).map_err(|e| e.to_string())?;
    last.remember(&path);
    Ok(Some(Written::Done {
        path: path.to_string_lossy().into_owned(),
        name: name_of(&path),
        mtime: mtime_ms(&path)?,
    }))
}

/// A map without a file, kept in the app's data folder (drafts/<id>.json) until it is saved.
#[derive(Serialize, Deserialize)]
struct Draft {
    id: String,
    name: String,
    text: String,
    #[serde(default)]
    updated: f64,
}

#[derive(Serialize, Deserialize)]
struct DraftBody {
    name: String,
    text: String,
}

fn drafts_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("drafts");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// The id names a file in the draft folder, so it may not climb out of it.
fn draft_path(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    let valid = !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !valid {
        return Err(format!("not a draft name: {id}"));
    }
    Ok(drafts_dir(app)?.join(format!("{id}.json")))
}

#[tauri::command]
fn draft_list(app: AppHandle) -> Result<Vec<Draft>, String> {
    let mut drafts = Vec::new();
    for entry in fs::read_dir(drafts_dir(&app)?).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let id = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        // A draft that cannot be read is skipped, not fatal: the others are still offered.
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let Ok(body) = serde_json::from_str::<DraftBody>(&text) else { continue };
        let Ok(updated) = mtime_ms(&path) else { continue };
        drafts.push(Draft { id, name: body.name, text: body.text, updated });
    }
    Ok(drafts)
}

#[tauri::command]
fn draft_write(app: AppHandle, draft: Draft) -> Result<(), String> {
    let path = draft_path(&app, &draft.id)?;
    let body = serde_json::to_string(&DraftBody { name: draft.name, text: draft.text })
        .map_err(|e| e.to_string())?;
    // A crash mid-write leaves the previous draft whole.
    write_atomic(&path, body.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
fn draft_touch(app: AppHandle, id: String) -> Result<(), String> {
    let path = draft_path(&app, &id)?;
    match fs::File::options().write(true).open(&path) {
        Ok(file) => file.set_modified(SystemTime::now()).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn draft_remove(app: AppHandle, id: String) -> Result<(), String> {
    match fs::remove_file(draft_path(&app, &id)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// The window of tauri.conf.json, the one a start opens.
const MAIN_WINDOW: &str = "main";

/// The app's windows, one map in each: the file each holds, so 開く brings
/// that window forward instead of opening the file twice, and the file a new window starts with.
#[derive(Default)]
struct Windows {
    shown: Mutex<HashMap<String, String>>,
    pending: Mutex<HashMap<String, String>>,
    next: AtomicU32,
}

/// 新規 or 開く from a window that holds a map: a new window, with the map at `path` or a new map.
/// Async, as a window made in a sync command hangs on Windows.
#[tauri::command]
async fn window_open(
    app: AppHandle,
    windows: State<'_, Windows>,
    path: Option<String>,
) -> Result<(), String> {
    let label = format!("map-{}", windows.next.fetch_add(1, Ordering::Relaxed) + 1);
    if let Some(path) = path {
        windows.pending.lock().map_err(|e| e.to_string())?.insert(label.clone(), path);
    }
    let made = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("ZZMind")
        .inner_size(1280.0, 820.0)
        .build();
    if let Err(error) = made {
        windows.pending.lock().map_err(|e| e.to_string())?.remove(&label);
        return Err(error.to_string());
    }
    Ok(())
}

/// Brings forward the window holding `path`: "here" when it is the asking one, "elsewhere" when
/// another, None when no window holds it.
#[tauri::command]
fn window_focus(
    window: WebviewWindow,
    windows: State<'_, Windows>,
    path: String,
) -> Result<Option<&'static str>, String> {
    let holder = {
        let shown = windows.shown.lock().map_err(|e| e.to_string())?;
        shown.iter().find(|(_, p)| same_path(p, &path)).map(|(label, _)| label.clone())
    };
    let Some(label) = holder else { return Ok(None) };
    if label == window.label() {
        return Ok(Some("here"));
    }
    match window.app_handle().get_webview_window(&label) {
        Some(other) => {
            // A minimized window comes back first; a failure leaves it where it is, nothing more.
            let _ = other.unminimize();
            let _ = other.set_focus();
            Ok(Some("elsewhere"))
        }
        None => Ok(None),
    }
}

/// The asking window now holds `path` (None: a map without a file).
#[tauri::command]
fn window_shows(
    window: WebviewWindow,
    windows: State<'_, Windows>,
    path: Option<String>,
) -> Result<(), String> {
    let mut shown = windows.shown.lock().map_err(|e| e.to_string())?;
    match path {
        Some(path) => shown.insert(window.label().to_string(), path),
        None => shown.remove(window.label()),
    };
    Ok(())
}

/// How many map files the start screen and ≡ list.
const RECENT_MAX: usize = 10;

/// A map file used lately: the path is its id, handed back to `recent_open`.
#[derive(Serialize)]
struct RecentEntry {
    id: String,
    name: String,
    folder: String,
}

fn recent_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("recent.json"))
}

/// The paths, newest first. A missing or broken list is an empty one.
fn recent_read(app: &AppHandle) -> Result<Vec<String>, String> {
    let text = fs::read_to_string(recent_path(app)?).unwrap_or_default();
    Ok(serde_json::from_str(&text).unwrap_or_default())
}

fn recent_write(app: &AppHandle, paths: &[String]) -> Result<(), String> {
    let path = recent_path(app)?;
    let body = serde_json::to_string(paths).map_err(|e| e.to_string())?;
    write_atomic(&path, body.as_bytes()).map_err(|e| e.to_string())
}

/// Windows paths differ only in case for the same file.
fn same_path(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

fn recent_entries(paths: &[String]) -> Vec<RecentEntry> {
    paths
        .iter()
        .map(|p| {
            let path = Path::new(p);
            RecentEntry {
                id: p.clone(),
                name: name_of(path),
                folder: path.parent().map(|d| d.to_string_lossy().into_owned()).unwrap_or_default(),
            }
        })
        .collect()
}

/// Listed as kept: whether a file is still there is found out when it is picked.
#[tauri::command]
fn recent_list(app: AppHandle) -> Result<Vec<RecentEntry>, String> {
    Ok(recent_entries(&recent_read(&app)?))
}

/// A map was linked to `path` (opened or saved): it moves to the top.
#[tauri::command]
fn recent_add(app: AppHandle, path: String) -> Result<Vec<RecentEntry>, String> {
    let mut paths = recent_read(&app)?;
    paths.retain(|p| !same_path(p, &path));
    paths.insert(0, path);
    paths.truncate(RECENT_MAX);
    recent_write(&app, &paths)?;
    Ok(recent_entries(&paths))
}

/// Reads a listed file; a file that is gone is taken off the list and resolves null.
#[tauri::command]
fn recent_open(
    app: AppHandle,
    last: State<'_, LastFolder>,
    path: String,
) -> Result<Option<PathFile>, String> {
    let file = Path::new(&path);
    if !file.is_file() {
        let mut paths = recent_read(&app)?;
        paths.retain(|p| !same_path(p, &path));
        recent_write(&app, &paths)?;
        return Ok(None);
    }
    last.remember(file);
    read(file).map(Some)
}

/// The user's app settings, beside recent.json. The page parses and checks
/// them (src/settings/app-settings.ts); here they are kept as they are.
fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

/// Null when there are none yet or they cannot be read: the page then uses the defaults.
#[tauri::command]
fn settings_read(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    let Ok(text) = fs::read_to_string(settings_path(&app)?) else { return Ok(None) };
    Ok(serde_json::from_str(&text).ok())
}

#[tauri::command]
fn settings_write(app: AppHandle, value: serde_json::Value) -> Result<(), String> {
    let path = settings_path(&app)?;
    let body = serde_json::to_string_pretty(&value).map_err(|e| e.to_string())?;
    write_atomic(&path, body.as_bytes()).map_err(|e| e.to_string())
}

/// The buttons of the question at start, in the user's language (from the page).
#[derive(Deserialize)]
struct RestoreButtons {
    open: String,
    discard: String,
    later: String,
}

/// Asked at start for a draft left by a crash: "open", "discard" or "later".
#[tauri::command]
async fn ask_restore(window: WebviewWindow, message: String, buttons: RestoreButtons) -> String {
    let result = window
        .dialog()
        .message(message)
        .title("ZZMind")
        .kind(MessageDialogKind::Info)
        .parent(&window)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            buttons.open.clone(),
            buttons.discard.clone(),
            buttons.later,
        ))
        .blocking_show_with_result();
    let choice = match result {
        MessageDialogResult::Yes => "open",
        MessageDialogResult::No => "discard",
        MessageDialogResult::Custom(label) if label == buttons.open => "open",
        MessageDialogResult::Custom(label) if label == buttons.discard => "discard",
        _ => "later",
    };
    choice.to_string()
}

/// The buttons of the question on close, in the user's language (from the page).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UnsavedButtons {
    save_as: String,
    discard: String,
    cancel: String,
}

/// Asked on close when autosave could not keep the map: "save", "discard" or "cancel".
/// `message` says why, in the page's words.
#[tauri::command]
async fn ask_unsaved(window: WebviewWindow, message: String, buttons: UnsavedButtons) -> String {
    let result = window
        .dialog()
        .message(message)
        .title("ZZMind")
        .kind(MessageDialogKind::Warning)
        .parent(&window)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            buttons.save_as.clone(),
            buttons.discard.clone(),
            buttons.cancel,
        ))
        .blocking_show_with_result();
    let choice = match result {
        MessageDialogResult::Yes => "save",
        MessageDialogResult::No => "discard",
        MessageDialogResult::Custom(label) if label == buttons.save_as => "save",
        MessageDialogResult::Custom(label) if label == buttons.discard => "discard",
        _ => "cancel",
    };
    choice.to_string()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(LastFolder::default())
        .manage(Windows::default())
        // The dialogs start where the newest recent map is, also after a restart.
        .setup(|app| {
            if let Some(path) = recent_read(app.handle()).ok().and_then(|p| p.into_iter().next()) {
                app.state::<LastFolder>().remember(Path::new(&path));
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                let windows = window.state::<Windows>();
                if let Ok(mut shown) = windows.shown.lock() {
                    shown.remove(window.label());
                }
                if let Ok(mut pending) = windows.pending.lock() {
                    pending.remove(window.label());
                };
            }
        })
        .invoke_handler(tauri::generate_handler![
            initial_file,
            window_open,
            window_focus,
            window_shows,
            pick_open,
            path_open,
            write_map,
            ask_unsaved,
            ask_restore,
            draft_list,
            draft_write,
            draft_touch,
            draft_remove,
            recent_list,
            recent_add,
            recent_open,
            settings_read,
            settings_write
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
