use std::fs;
use std::io::Read;
use std::path::Path;
use tauri::Manager;

const LIMIT: u64 = 64 * 1024 * 1024;

fn matches(name: &str, title: &str) -> bool {
    if title.trim().is_empty() || name.starts_with('.') || name.contains(['/', '\\']) {
        return false;
    }
    let Some((stem, ext)) = name.rsplit_once('.') else {
        return false;
    };
    if !matches!(ext.to_ascii_lowercase().as_str(), "zip" | "epub" | "txt") {
        return false;
    }
    // The source uses "12345-title.zip"; browsers may add " (1)".
    let mut base = stem;
    if let Some((prefix, n)) = stem.strip_suffix(')').and_then(|s| s.rsplit_once(" (")) {
        if !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()) {
            base = prefix;
        }
    }
    [stem, base].iter().any(|s| {
        *s == title
            || s.split_once('-').is_some_and(|(id, rest)| {
                !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()) && rest == title
            })
    })
}

fn find(dir: &Path, title: &str) -> Result<Option<String>, String> {
    let entries = fs::read_dir(dir).map_err(|_| "无法访问下载目录，请手动选择文件")?;
    Ok(entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            if !matches(&name, title) || !entry.file_type().ok()?.is_file() {
                return None;
            }
            let info = entry.metadata().ok()?;
            if info.len() == 0 || info.len() > LIMIT {
                return None;
            }
            Some((info.modified().ok()?, name))
        })
        .max()
        .map(|(_, name)| name))
}

#[tauri::command]
pub async fn find_download(app: tauri::AppHandle, title: String) -> Result<Option<String>, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    find(&dir, &title)
}

#[tauri::command]
pub async fn read_download(
    app: tauri::AppHandle,
    title: String,
    name: String,
) -> Result<tauri::ipc::Response, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    if find(&dir, &title)?.as_deref() != Some(&name) {
        return Err("文件已变更，请重新匹配或手动选择".into());
    }
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file = options
        .open(dir.join(&name))
        .map_err(|_| "无法读取文件，请手动选择")?;
    let info = file.metadata().map_err(|e| e.to_string())?;
    if !info.is_file() || info.len() > LIMIT {
        return Err("文件不可用或大于 64 MB".into());
    }
    let mut data = Vec::new();
    file.take(LIMIT + 1)
        .read_to_end(&mut data)
        .map_err(|e| e.to_string())?;
    if data.len() as u64 != info.len() {
        return Err("请等待下载完成后再试".into());
    }
    Ok(tauri::ipc::Response::new(data))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_matches_specific_book() {
        for name in [
            "12345-夜游.zip",
            "夜游.epub",
            "12345-夜游 (1).ZIP",
            "夜游.txt",
        ] {
            assert!(matches(name, "夜游"));
        }
        for name in [
            "12345-夜游续集.zip",
            "夜游.zip.crdownload",
            "夜游.url",
            "夜游.zip.exe",
            "../夜游.zip",
            "说明-夜游.zip",
        ] {
            assert!(!matches(name, "夜游"));
        }
    }
    #[cfg(unix)]
    #[test]
    fn ignores_symlinks_and_partial_files() {
        let dir = std::env::temp_dir().join(format!("ireader-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("sample.zip.part"), b"x").unwrap();
        std::os::unix::fs::symlink(dir.join("sample.zip.part"), dir.join("sample.zip")).unwrap();
        assert_eq!(find(&dir, "sample").unwrap(), None);
        fs::write(dir.join("5-sample.zip"), b"x").unwrap();
        assert_eq!(
            find(&dir, "sample").unwrap().as_deref(),
            Some("5-sample.zip")
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
