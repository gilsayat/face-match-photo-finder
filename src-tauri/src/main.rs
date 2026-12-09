#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;
use tauri::ipc::Response;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct AuthorizedRoots(Arc<Mutex<HashSet<PathBuf>>>);

impl Default for AuthorizedRoots {
    fn default() -> Self {
        Self(Arc::new(Mutex::new(HashSet::new())))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SelectedFolder {
    root_path: String,
    root_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WalkedFile {
    name: String,
    full_path: String,
    relative_path: String,
    folder_path: String,
    size: u64,
    last_modified: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WalkedIssue {
    kind: String,
    path: String,
    folder_path: String,
    reason: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WalkResult {
    root_path: String,
    root_name: String,
    folder_count: usize,
    files: Vec<WalkedFile>,
    issues: Vec<WalkedIssue>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ActionResult {
    ok: bool,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RenameResult {
    ok: bool,
    new_name: Option<String>,
    new_full_path: Option<String>,
    error: Option<String>,
}

fn validate_filename_stem(stem: &str) -> Result<String, String> {
    let trimmed = stem.trim();
    if trimmed.is_empty() {
        return Err("Filename cannot be empty.".to_string());
    }
    if trimmed.len() > 180 {
        return Err("Filename is too long (max 180 characters).".to_string());
    }
    if trimmed.ends_with('.') || trimmed.ends_with(' ') {
        return Err("Filename cannot end with a period or space.".to_string());
    }
    if trimmed.contains("..") {
        return Err("Filename cannot contain '..'.".to_string());
    }
    for ch in trimmed.chars() {
        if (ch as u32) < 32
            || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
        {
            return Err("Filename contains invalid Windows characters (\\ / : * ? \" < > |).".to_string());
        }
    }
    let upper = trimmed.to_ascii_uppercase();
    let is_reserved = matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if is_reserved {
        return Err(format!("\"{}\" is a reserved Windows filename.", trimmed));
    }
    Ok(trimmed.to_string())
}

fn canonicalize_lossy(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

fn clean_display_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", stripped)
    } else if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        raw.into_owned()
    }
}

fn is_path_authorized(roots: &Arc<Mutex<HashSet<PathBuf>>>, target: &Path) -> bool {
    let canonical = canonicalize_lossy(target);
    let guard = match roots.lock() {
        Ok(g) => g,
        Err(_) => return false,
    };
    guard.iter().any(|root| canonical.starts_with(root))
}

fn get_extension(filename: &str) -> String {
    Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default()
}

fn is_supported_ext(ext: &str) -> bool {
    matches!(ext, "jpg" | "jpeg" | "png" | "webp" | "bmp")
}

fn unsupported_reason(ext: &str) -> Option<String> {
    match ext {
        "heic" | "heif" => Some("HEIC/HEIF skipped by configuration".to_string()),
        "raw" | "cr2" | "cr3" | "nef" | "arw" | "dng" | "orf" | "rw2" | "tif" | "tiff"
        | "psd" | "gif" | "avif" | "svg" | "mp4" | "mov" | "avi" | "mkv" => {
            Some(format!("Unsupported format (.{})", ext))
        }
        _ => None,
    }
}

#[tauri::command]
async fn select_folder(
    state: tauri::State<'_, AuthorizedRoots>,
) -> Result<Option<SelectedFolder>, String> {
    let roots = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let picked = rfd::FileDialog::new()
            .set_title("Select Target Photo Folder")
            .pick_folder();

        let Some(dir) = picked else {
            return Ok(None);
        };

        let canonical = canonicalize_lossy(&dir);
        let display_path = clean_display_path(&canonical);
        let root_name = Path::new(&display_path)
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| display_path.clone());

        if let Ok(mut guard) = roots.lock() {
            guard.insert(canonical);
        }

        Ok(Some(SelectedFolder {
            root_path: display_path,
            root_name,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Opens a native Windows file picker for ONE reference photo and returns
/// `[u32_le(name_len) | utf8_name | raw_image_bytes]` as binary IPC (empty response = cancelled).
#[tauri::command]
async fn select_reference_photo() -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = rfd::FileDialog::new()
            .set_title("Select Reference Photo")
            .add_filter("Photos", &["jpg", "jpeg", "png", "webp", "bmp"])
            .pick_file();

        let Some(file_path) = picked else {
            return Ok(Response::new(Vec::new()));
        };

        let name = file_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("reference.jpg")
            .as_bytes()
            .to_vec();
        let bytes = fs::read(&file_path)
            .map_err(|e| format!("Unable to read reference photo: {}", e))?;

        let name_len = (name.len() as u32).to_le_bytes();
        let mut payload = Vec::with_capacity(4 + name.len() + bytes.len());
        payload.extend_from_slice(&name_len);
        payload.extend_from_slice(&name);
        payload.extend_from_slice(&bytes);

        Ok(Response::new(payload))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Reads an image directly from the native Windows clipboard (e.g. Win+Shift+S / Copy Image)
/// and encodes it to PNG bytes returned over binary IPC (empty response = no image on clipboard).
#[tauri::command]
async fn read_clipboard_image() -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut clipboard = match arboard::Clipboard::new() {
            Ok(cb) => cb,
            Err(_) => return Ok(Response::new(Vec::new())),
        };

        let img_data = match clipboard.get_image() {
            Ok(img) => img,
            Err(_) => return Ok(Response::new(Vec::new())),
        };

        if img_data.width == 0 || img_data.height == 0 {
            return Ok(Response::new(Vec::new()));
        }

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(
                &mut png_bytes,
                img_data.width as u32,
                img_data.height as u32,
            );
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder
                .write_header()
                .map_err(|e| format!("Clipboard PNG header error: {}", e))?;
            writer
                .write_image_data(img_data.bytes.as_ref())
                .map_err(|e| format!("Clipboard PNG encode error: {}", e))?;
        }

        Ok(Response::new(png_bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn walk_recursive(
    current_dir: &Path,
    root_name: &str,
    rel_prefix: &str,
    visited_folders: &mut HashSet<PathBuf>,
    files: &mut Vec<WalkedFile>,
    issues: &mut Vec<WalkedIssue>,
) {
    let entries = match fs::read_dir(current_dir) {
        Ok(rd) => rd,
        Err(err) => {
            let dir_str = clean_display_path(current_dir);
            let is_perm = err.kind() == ErrorKind::PermissionDenied;
            issues.push(WalkedIssue {
                kind: if is_perm { "permission" } else { "error" }.to_string(),
                path: dir_str.clone(),
                folder_path: dir_str,
                reason: if is_perm {
                    "Permission denied — folder could not be read".to_string()
                } else {
                    format!("Could not open folder ({})", err)
                },
            });
            return;
        }
    };

    let current_dir_display = clean_display_path(current_dir);

    for entry_res in entries {
        let entry = match entry_res {
            Ok(e) => e,
            Err(err) => {
                issues.push(WalkedIssue {
                    kind: if err.kind() == ErrorKind::PermissionDenied {
                        "permission"
                    } else {
                        "error"
                    }
                    .to_string(),
                    path: current_dir_display.clone(),
                    folder_path: current_dir_display.clone(),
                    reason: format!("Could not read directory entry ({})", err),
                });
                continue;
            }
        };

        let name_os = entry.file_name();
        let name = name_os.to_string_lossy().into_owned();
        if name.starts_with('.') || name == "Thumbs.db" {
            continue;
        }

        let entry_path = entry.path();
        let rel_path = if rel_prefix.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", rel_prefix, name)
        };

        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(err) => {
                issues.push(WalkedIssue {
                    kind: if err.kind() == ErrorKind::PermissionDenied {
                        "permission"
                    } else {
                        "unreadable"
                    }
                    .to_string(),
                    path: clean_display_path(&entry_path),
                    folder_path: current_dir_display.clone(),
                    reason: format!("Unable to inspect entry ({})", err),
                });
                continue;
            }
        };

        if file_type.is_dir() {
            visited_folders.insert(entry_path.clone());
            walk_recursive(
                &entry_path,
                root_name,
                &rel_path,
                visited_folders,
                files,
                issues,
            );
        } else if file_type.is_file() {
            let ext = get_extension(&name);
            let full_display = clean_display_path(&entry_path);

            if is_supported_ext(&ext) {
                match fs::metadata(&entry_path) {
                    Ok(meta) => {
                        let last_modified = meta
                            .modified()
                            .ok()
                            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0);

                        files.push(WalkedFile {
                            name,
                            full_path: full_display,
                            relative_path: format!("{}/{}", root_name, rel_path),
                            folder_path: current_dir_display.clone(),
                            size: meta.len(),
                            last_modified,
                        });
                    }
                    Err(err) => {
                        issues.push(WalkedIssue {
                            kind: if err.kind() == ErrorKind::PermissionDenied {
                                "permission"
                            } else {
                                "unreadable"
                            }
                            .to_string(),
                            path: full_display,
                            folder_path: current_dir_display.clone(),
                            reason: format!("Unable to read file metadata ({})", err),
                        });
                    }
                }
            } else if let Some(reason) = unsupported_reason(&ext) {
                issues.push(WalkedIssue {
                    kind: "unsupported".to_string(),
                    path: full_display,
                    folder_path: current_dir_display.clone(),
                    reason,
                });
            }
        }
    }
}

#[tauri::command]
async fn walk_directory(
    root_path: String,
    state: tauri::State<'_, AuthorizedRoots>,
) -> Result<WalkResult, String> {
    let roots = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root_pb = PathBuf::from(&root_path);
        if !is_path_authorized(&roots, &root_pb) {
            return Err("Unauthorized folder path".to_string());
        }

        let canonical_root = canonicalize_lossy(&root_pb);
        let display_root = clean_display_path(&canonical_root);
        let root_name = Path::new(&display_root)
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| display_root.clone());

        let mut visited_folders = HashSet::new();
        visited_folders.insert(canonical_root.clone());
        let mut files = Vec::new();
        let mut issues = Vec::new();

        walk_recursive(
            &canonical_root,
            &root_name,
            "",
            &mut visited_folders,
            &mut files,
            &mut issues,
        );

        Ok(WalkResult {
            root_path: display_root,
            root_name,
            folder_count: visited_folders.len(),
            files,
            issues,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Reads ONE file lazily, computes its 32-byte SHA-256 digest in Rust,
/// and returns `[32-byte digest | raw image bytes]` as a zero-overhead binary IPC response.
#[tauri::command]
async fn read_file_with_hash(
    full_path: String,
    state: tauri::State<'_, AuthorizedRoots>,
) -> Result<Response, String> {
    let roots = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let pb = PathBuf::from(&full_path);
        if !is_path_authorized(&roots, &pb) {
            return Err("Unauthorized file path".to_string());
        }

        let bytes = fs::read(&pb).map_err(|e| format!("Unable to read file: {}", e))?;
        let digest = Sha256::digest(&bytes);

        let mut payload = Vec::with_capacity(32 + bytes.len());
        payload.extend_from_slice(digest.as_slice());
        payload.extend_from_slice(&bytes);
        Ok(Response::new(payload))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_original_photo(
    full_path: String,
    state: tauri::State<'_, AuthorizedRoots>,
) -> ActionResult {
    let pb = PathBuf::from(&full_path);
    if !is_path_authorized(&state.0, &pb) {
        return ActionResult {
            ok: false,
            error: Some("Unauthorized path".to_string()),
        };
    }

    let clean = clean_display_path(&pb);

    #[cfg(target_os = "windows")]
    let res = Command::new("explorer")
        .arg(&clean)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();

    #[cfg(target_os = "macos")]
    let res = Command::new("open").arg(&clean).spawn();

    #[cfg(all(unix, not(target_os = "macos")))]
    let res = Command::new("xdg-open").arg(&clean).spawn();

    match res {
        Ok(_) => ActionResult {
            ok: true,
            error: None,
        },
        Err(err) => ActionResult {
            ok: false,
            error: Some(err.to_string()),
        },
    }
}

#[tauri::command]
fn open_containing_folder(
    full_path: String,
    state: tauri::State<'_, AuthorizedRoots>,
) -> ActionResult {
    let pb = PathBuf::from(&full_path);
    if !is_path_authorized(&state.0, &pb) {
        return ActionResult {
            ok: false,
            error: Some("Unauthorized path".to_string()),
        };
    }

    let clean = clean_display_path(&pb).replace('"', "");

    #[cfg(target_os = "windows")]
    let res = Command::new("explorer")
        .raw_arg(format!("/select,\"{}\"", clean))
        .spawn();

    #[cfg(target_os = "macos")]
    let res = Command::new("open").args(["-R", &clean]).spawn();

    #[cfg(all(unix, not(target_os = "macos")))]
    let res = {
        let parent = pb
            .parent()
            .map(clean_display_path)
            .unwrap_or_else(|| clean.clone());
        Command::new("xdg-open").arg(&parent).spawn()
    };

    match res {
        Ok(_) => ActionResult {
            ok: true,
            error: None,
        },
        Err(err) => ActionResult {
            ok: false,
            error: Some(err.to_string()),
        },
    }
}

#[tauri::command]
fn rename_photo_file(
    full_path: String,
    new_stem: String,
    state: tauri::State<'_, AuthorizedRoots>,
) -> RenameResult {
    let pb = PathBuf::from(&full_path);
    if !is_path_authorized(&state.0, &pb) {
        return RenameResult {
            ok: false,
            new_name: None,
            new_full_path: None,
            error: Some("Unauthorized file path.".to_string()),
        };
    }

    if !pb.is_file() {
        return RenameResult {
            ok: false,
            new_name: None,
            new_full_path: None,
            error: Some("Original photo file was not found on disk.".to_string()),
        };
    }

    let valid_stem = match validate_filename_stem(&new_stem) {
        Ok(s) => s,
        Err(msg) => {
            return RenameResult {
                ok: false,
                new_name: None,
                new_full_path: None,
                error: Some(msg),
            };
        }
    };

    let Some(parent_dir) = pb.parent() else {
        return RenameResult {
            ok: false,
            new_name: None,
            new_full_path: None,
            error: Some("Unable to determine parent folder.".to_string()),
        };
    };

    let current_name = pb
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_string();

    let ext = pb
        .extension()
        .and_then(|e| e.to_str())
        .filter(|e| !e.is_empty());

    let new_name = match ext {
        Some(e) => format!("{}.{}", valid_stem, e),
        None => valid_stem,
    };

    if new_name == current_name {
        return RenameResult {
            ok: true,
            new_name: Some(current_name),
            new_full_path: Some(clean_display_path(&pb)),
            error: None,
        };
    }

    let new_path = parent_dir.join(&new_name);
    let is_case_only_change = new_name.eq_ignore_ascii_case(&current_name);

    if !is_case_only_change {
        let mut collides = new_path.exists();
        if !collides {
            if let Ok(entries) = fs::read_dir(parent_dir) {
                for entry in entries.flatten() {
                    if let Some(existing) = entry.file_name().to_str() {
                        if existing.eq_ignore_ascii_case(&new_name) {
                            collides = true;
                            break;
                        }
                    }
                }
            }
        }
        if collides {
            return RenameResult {
                ok: false,
                new_name: None,
                new_full_path: None,
                error: Some(format!(
                    "A file named \"{}\" already exists in this folder.",
                    new_name
                )),
            };
        }
    }

    match fs::rename(&pb, &new_path) {
        Ok(()) => RenameResult {
            ok: true,
            new_name: Some(new_name),
            new_full_path: Some(clean_display_path(&new_path)),
            error: None,
        },
        Err(err) => RenameResult {
            ok: false,
            new_name: None,
            new_full_path: None,
            error: Some(format!("Could not rename file: {}", err)),
        },
    }
}

fn main() {
    tauri::Builder::default()
        .manage(AuthorizedRoots::default())
        .invoke_handler(tauri::generate_handler![
            select_folder,
            select_reference_photo,
            read_clipboard_image,
            walk_directory,
            read_file_with_hash,
            open_original_photo,
            open_containing_folder,
            rename_photo_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running PhotoLab Focal Match");
}
