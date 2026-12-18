mod downloads;
#[tauri::command]
fn open_source(url: String) -> Result<(), String> {
    if !url.starts_with("https://url89.ctfile.com/f/") {
        return Err("不支持该来源".into());
    }
    std::process::Command::new("/usr/bin/open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn export_book(app: tauri::AppHandle, name: String, data: Vec<u8>) -> Result<String, String> {
    use std::io::Write;
    use tauri::Manager;
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let safe = name.replace(['/', ':', '\\'], "_");
    if !safe.ends_with(".epub") && !safe.ends_with(".txt") {
        return Err("不支持该文件格式".into());
    }
    for i in 0..100 {
        let path = dir.join(if i == 0 {
            safe.clone()
        } else {
            format!("{}-{}", i, safe)
        });
        match std::fs::File::create_new(&path) {
            Ok(mut file) => {
                file.write_all(&data).map_err(|e| e.to_string())?;
                return Ok(path.display().to_string());
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("同名文件过多".into())
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_source,
            export_book,
            downloads::find_download,
            downloads::read_download
        ])
        .run(tauri::generate_context!())
        .expect("iReader could not start");
}
