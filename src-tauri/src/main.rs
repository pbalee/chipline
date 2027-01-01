// LemonNC – Windows-változat (Tauri + a Windows beépített WebView2 motorja).
// A felület ugyanaz, mint az Electron-változaté (www/); ez a fájl a fő folyamat:
// fájlműveletek, ablakok, és a mappaengedélyek (csak a felhasználó által kiválasztott mappák).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent, DragDropEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

const WIN: bool = cfg!(windows);

// ---------------------------------------------------------------- mappák
struct Dirs {
    portable: Option<PathBuf>, // ha az .exe mellett írható a CNC-Editor mappa: minden adat oda kerül
    sys: PathBuf,              // belső mappa (config.json, approved-folders.json, WebView2 adatok)
}
static DIRS: OnceLock<Dirs> = OnceLock::new();
fn dirs_() -> &'static Dirs { DIRS.get().expect("dirs") }

fn writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() { return false; }
    let t = dir.join(".irasteszt");
    let ok = fs::write(&t, b"x").is_ok();
    let _ = fs::remove_file(&t);
    ok
}
fn init_dirs() -> Dirs {
    let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf()));
    let portable = if WIN && !cfg!(debug_assertions) || std::env::var_os("CHIPLINE_PORTABLE").is_some() {
        exe_dir.filter(|d| writable(&d.join("CNC-Editor")))
    } else { None };
    let sys = match &portable {
        Some(d) => d.join("CNC-Editor").join(".rendszer"),
        // ugyanaz a hely, mint az Electron-változatnál; a program régi neve (ChipLine) marad, így a beállítások megmaradnak
        None => dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("ChipLine"),
    };
    let _ = fs::create_dir_all(&sys);
    #[cfg(windows)]
    if portable.is_some() {
        // rejtett mappa legyen
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("attrib").arg("+h").arg(&sys).creation_flags(0x0800_0000).status();
    }
    Dirs { portable, sys }
}
fn default_folder_path() -> PathBuf {
    match &dirs_().portable {
        Some(d) => d.clone(),
        None => dirs::document_dir().or_else(dirs::home_dir).unwrap_or_else(|| PathBuf::from(".")),
    }
}
fn cfg_path() -> PathBuf { dirs_().sys.join("config.json") }
fn roots_path() -> PathBuf { dirs_().sys.join("approved-folders.json") }

// ---------------------------------------------------------------- útvonalak, engedélyek
fn sep() -> char { if WIN { '\\' } else { '/' } }
fn key(p: &Path) -> String {
    let mut s = p.to_string_lossy().to_string();
    if WIN { s = s.replace('/', "\\").to_lowercase(); }
    while s.len() > 1 && s.ends_with(sep()) && !(WIN && s.len() == 3 && s.ends_with(":\\")) { s.pop(); }
    s
}
/// Valódi útvonal (szimbolikus linkek feloldva); nem létező fájlnál a legközelebbi létező szülőből.
fn real(p: &Path) -> String {
    let abs = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    let mut cur = abs.clone();
    let mut rest: Vec<std::ffi::OsString> = vec![];
    for _ in 0..64 {
        if let Ok(r) = dunce::canonicalize(&cur) {
            let mut out = r;
            for x in rest.iter().rev() { out.push(x); }
            return key(&normalize(&out));
        }
        match (cur.parent(), cur.file_name()) {
            (Some(up), Some(name)) => { rest.push(name.to_os_string()); cur = up.to_path_buf(); }
            _ => break,
        }
    }
    key(&normalize(&abs))
}
/// „..” és „.” feloldása (a nem létező részben is)
fn normalize(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => { out.pop(); }
            std::path::Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}
fn inside(n: &str, r: &str) -> bool {
    if n == r { return true; }
    let rr = if r.ends_with(sep()) { r.to_string() } else { format!("{}{}", r, sep()) };
    n.starts_with(&rr)
}
fn too_broad(n: &str) -> bool {
    let p = Path::new(n);
    if p.parent().is_none() || (WIN && n.len() <= 3) { return true; }             // gyökér / meghajtó
    if let Some(h) = dirs::home_dir() { if n == key(&h) { return true; } }       // a teljes saját mappa
    let sys: &[&str] = if WIN {
        &["c:\\windows", "c:\\program files", "c:\\program files (x86)", "c:\\programdata"]
    } else {
        &["/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/dev", "/proc", "/sys", "/root", "/var", "/opt", "/run", "/srv"]
    };
    if sys.iter().any(|s| inside(n, s)) && !n.starts_with("/run/media/") { return true; }
    false
}
fn bad(p: &str) -> bool { p.is_empty() || p.len() > 4096 || p.contains('\0') || !Path::new(p).is_absolute() }

static ROOTS: Mutex<Option<BTreeSet<String>>> = Mutex::new(None);
fn with_roots<R>(f: impl FnOnce(&mut BTreeSet<String>) -> R) -> R {
    let mut g = ROOTS.lock().unwrap();
    if g.is_none() {
        let mut set = BTreeSet::new();
        match fs::read_to_string(roots_path()).ok().and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok()) {
            Some(list) => { for r in list { if !too_broad(&r) { set.insert(r); } } }
            None => {
                // első indítás: csak a saját config.json-ban tárolt adatmappa kerül át
                if let Some(df) = read_cfg().get("dataFolder").and_then(|v| v.as_str()) {
                    if Path::new(df).is_absolute() { let n = real(&Path::new(df).join("CNC-Editor")); if !too_broad(&n) { set.insert(n); } }
                }
                save_roots(&set);
            }
        }
        *g = Some(set);
    }
    f(g.as_mut().unwrap())
}
fn save_roots(set: &BTreeSet<String>) {
    let list: Vec<&String> = set.iter().collect();
    let _ = fs::write(roots_path(), serde_json::to_string_pretty(&list).unwrap_or_default());
}
fn approve(dir: &Path) -> bool {
    let n = real(dir);
    if too_broad(&n) { return false; }
    with_roots(|set| { if set.insert(n) { save_roots(set); } });
    true
}
fn allowed(p: &str) -> bool {
    if bad(p) { return false; }
    let n = real(Path::new(p));
    // a program belső mappája soha nem érhető el a felületről
    if inside(&n, &real(&dirs_().sys)) { return false; }
    let own = real(&default_folder_path().join("CNC-Editor"));
    if inside(&n, &own) { return true; }
    with_roots(|set| set.iter().any(|r| inside(&n, r)))
}
fn guard(p: &str) -> Result<(), String> {
    if allowed(p) { Ok(()) } else { Err(format!("NINCS_ENGEDÉLY: A program ehhez a helyhez nem fér hozzá: {p}")) }
}

// ---------------------------------------------------------------- szövegkódolás
fn decode(b: &[u8], enc: &str) -> String {
    if enc.eq_ignore_ascii_case("utf8") || enc.eq_ignore_ascii_case("utf-8") { String::from_utf8_lossy(b).to_string() }
    else { b.iter().map(|&c| c as char).collect() }          // latin1: bájthű
}
fn encode(s: &str, enc: &str) -> Vec<u8> {
    if enc.eq_ignore_ascii_case("utf8") || enc.eq_ignore_ascii_case("utf-8") { s.as_bytes().to_vec() }
    else { s.chars().map(|c| if (c as u32) < 256 { c as u8 } else { b'?' }).collect() }
}
fn read_cfg() -> Value { fs::read_to_string(cfg_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Object(Default::default())) }

// ---------------------------------------------------------------- parancsok (a felület hívja)
#[tauri::command] fn get_config() -> Value { read_cfg() }
#[tauri::command] fn set_config(c: Value) -> Result<(), String> {
    fs::write(cfg_path(), serde_json::to_string_pretty(&c).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}
#[tauri::command] fn default_folder() -> String { default_folder_path().to_string_lossy().to_string() }
#[tauri::command] fn read_app_file(app: AppHandle, name: String) -> Result<String, String> {
    let base = Path::new(&name).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    app.asset_resolver().get(base).map(|a| String::from_utf8_lossy(&a.bytes).to_string()).ok_or_else(|| "nincs ilyen fájl".into())
}
#[tauri::command] fn read_file(p: String, enc: Option<String>) -> Result<String, String> {
    guard(&p)?;
    let b = fs::read(&p).map_err(|e| e.to_string())?;
    Ok(decode(&b, enc.as_deref().unwrap_or("latin1")))
}
#[tauri::command] fn write_file(p: String, text: String, enc: Option<String>) -> Result<(), String> {
    guard(&p)?;
    if let Some(d) = Path::new(&p).parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    fs::write(&p, encode(&text, enc.as_deref().unwrap_or("latin1"))).map_err(|e| e.to_string())
}
#[tauri::command] fn mkdirp(p: String) -> Result<(), String> { guard(&p)?; fs::create_dir_all(&p).map_err(|e| e.to_string()) }
#[tauri::command] fn list_dir(p: String) -> Result<Vec<Value>, String> {
    guard(&p)?;
    let mut out = vec![];
    for e in fs::read_dir(&p).map_err(|e| e.to_string())?.flatten() {
        let dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
        out.push(serde_json::json!({ "name": e.file_name().to_string_lossy(), "dir": dir }));
    }
    Ok(out)
}
fn start_dir(dir: &Option<String>) -> PathBuf {
    dir.as_ref().filter(|d| !d.is_empty() && Path::new(d).is_dir()).map(PathBuf::from).unwrap_or_else(default_folder_path)
}
#[tauri::command] async fn open_file(app: AppHandle, dir: Option<String>) -> Result<Option<String>, String> {
    let d = start_dir(&dir);
    let r = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_directory(d)
        .add_filter("Minden fájl", &["*"]).add_filter("NC programok", &["nc", "txt", "iso", "prg", "cnc", "tap", "eia", "min"])
        .blocking_pick_file()).await.map_err(|e| e.to_string())?;
    Ok(r.and_then(|f| f.into_path().ok()).map(|p| { if let Some(d) = p.parent() { approve(d); } p.to_string_lossy().to_string() }))
}
#[tauri::command] async fn open_files(app: AppHandle, dir: Option<String>) -> Result<Vec<String>, String> {
    let d = start_dir(&dir);
    let r = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_directory(d)
        .set_title("Alprogramok kiválasztása (több is)").blocking_pick_files()).await.map_err(|e| e.to_string())?;
    Ok(r.unwrap_or_default().into_iter().filter_map(|f| f.into_path().ok())
        .map(|p| { if let Some(d) = p.parent() { approve(d); } p.to_string_lossy().to_string() }).collect())
}
#[tauri::command] async fn save_file(app: AppHandle, dir: Option<String>, name: Option<String>) -> Result<Option<String>, String> {
    let d = start_dir(&dir);
    let n = name.unwrap_or_else(|| "O0001".into());
    let r = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_directory(d).set_file_name(n)
        .blocking_save_file()).await.map_err(|e| e.to_string())?;
    Ok(r.and_then(|f| f.into_path().ok()).map(|p| { if let Some(d) = p.parent() { approve(d); } p.to_string_lossy().to_string() }))
}
#[tauri::command] async fn pick_folder(app: AppHandle, title: Option<String>) -> Result<Option<String>, String> {
    let t = title.clone().unwrap_or_else(|| "Adatmappa (ebben jön létre a CNC-Editor mappa)".into());
    let r = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title(t).blocking_pick_folder()).await.map_err(|e| e.to_string())?;
    Ok(r.and_then(|f| f.into_path().ok()).map(|p| {
        // adatmappa választás (cím nélkül): csak a benne létrejövő CNC-Editor mappa kap engedélyt
        if title.is_some() { approve(&p); } else { approve(&p.join("CNC-Editor")); }
        p.to_string_lossy().to_string()
    }))
}
/// A program mappája a fájlkezelőben, a fájl kijelölve (csak engedélyezett mappa).
#[tauri::command] fn show_in_folder(p: String) -> Result<(), String> {
    guard(&p)?;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let q = p.replace('/', "\\");
        if q.contains('"') { return Err("hibás útvonal".into()); }
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{q}\"")).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    {
        let dir = Path::new(&p).parent().unwrap_or(Path::new("/")).to_path_buf();
        std::process::Command::new("xdg-open").arg(dir).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}
/// A felhasználó natív ablakban engedélyez egy mappát (pl. régi munkamenetből visszatöltött fájl mentésekor).
#[tauri::command] async fn request_access(app: AppHandle, p: String) -> Result<bool, String> {
    if bad(&p) { return Ok(false); }
    let dir = Path::new(&p).parent().map(|d| d.to_path_buf()).unwrap_or_default();
    let msg = format!("A program ehhez a mappához még nem kapott engedélyt:\n{}\n\nA biztonság miatt csak az általad kiválasztott mappákban dolgozik. Kiválasztod ezt a mappát?", dir.display());
    let a2 = app.clone();
    let ok = tauri::async_runtime::spawn_blocking(move || a2.dialog().message(msg).title("Hozzáférés kell")
        .buttons(MessageDialogButtons::OkCancelCustom("Mappa kiválasztása".into(), "Mégse".into())).blocking_show()).await.map_err(|e| e.to_string())?;
    if !ok { return Ok(false); }
    let d2 = dir.clone();
    let r = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_directory(d2).set_title("Engedélyezett mappa").blocking_pick_folder()).await.map_err(|e| e.to_string())?;
    match r.and_then(|f| f.into_path().ok()) { Some(d) => { approve(&d); Ok(allowed(&p)) } None => Ok(false) }
}

// ---------------------------------------------------------------- bezárás (nem mentett programnál a felület kérdez)
static CLOSE_OK: AtomicBool = AtomicBool::new(false);
static LAST_CLOSE: AtomicU64 = AtomicU64::new(0);
#[tauri::command] fn close_confirmed(app: AppHandle) {
    CLOSE_OK.store(true, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") { let _ = w.close(); }
}

// ---------------------------------------------------------------- önteszt (csak fejlesztéshez: CHIPLINE_SELFTEST=1)
#[tauri::command] fn selftest_enabled() -> bool { std::env::var_os("CHIPLINE_SELFTEST").is_some() }
#[tauri::command] fn selftest_report(app: AppHandle, text: String) { println!("{text}"); app.exit(0); }

// ---------------------------------------------------------------- WebView2 ellenőrzés (Windows)
// Ha a gépen nincs WebView2: 1) a program melletti „WebView2” mappát használja (hordozható motor),
// 2) különben magyar nyelvű üzenet, és felajánlja a minden gépen futó „kompatibilis” változat letöltését.
#[cfg(windows)]
fn ensure_webview2() -> bool {
    if wry::webview_version().is_ok() { return true; }
    if let Some(dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("WebView2"))) {
        let mut cands = vec![dir.clone()];
        if let Ok(rd) = fs::read_dir(&dir) { for e in rd.flatten() { if e.path().is_dir() { cands.push(e.path()); } } }
        if let Some(found) = cands.into_iter().find(|d| d.join("msedgewebview2.exe").is_file()) {
            std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &found);
            return true;
        }
    }
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONWARNING, MB_YESNO, IDYES};
    let w = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let text = w("Ezen a gépen nincs meg a Microsoft WebView2 (a Windows beépített böngészőmotorja), ezért ez a kis változat itt nem tud elindulni.\n\nMegoldás:\n • Töltsd le a minden gépen futó „kompatibilis” változatot (LemonNC-Windows-kompatibilis.zip) – nem kell hozzá semmit telepíteni, és ugyanazt a CNC-Editor mappát használja.\n • Vagy, ha szabad: telepítsd a WebView2-t a Microsofttól.\n • Vagy: tegyél a program mellé egy „WebView2” mappát a WebView2 motorral (hordozható).\n\nMegnyissam a letöltési oldalt (kompatibilis változat)?");
    let cap = w("LemonNC");
    let r = unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), cap.as_ptr(), MB_YESNO | MB_ICONWARNING) };
    if r == IDYES {
        let _ = std::process::Command::new("explorer").arg("https://github.com/pbalee/chipline/releases/tag/legujabb").spawn();
    }
    false
}
#[cfg(not(windows))]
fn ensure_webview2() -> bool { true }

fn now_ms() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

fn main() {
    if !ensure_webview2() { return; }
    let _ = DIRS.set(init_dirs());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_config, set_config, default_folder, read_app_file, read_file, write_file, mkdirp, list_dir,
            open_file, open_files, save_file, pick_folder, show_in_folder, request_access, close_confirmed, selftest_enabled, selftest_report
        ])
        .setup(|app| {
            let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("LemonNC")
                .inner_size(1400.0, 900.0)
                .min_inner_size(640.0, 420.0)
                // csak a program saját oldala tölthető be – külső weboldal nem
                .on_navigation(|u| matches!(u.scheme(), "tauri" | "asset") || u.host_str() == Some("tauri.localhost") || u.host_str() == Some("localhost") && u.scheme() != "file");
            if dirs_().portable.is_some() { b = b.data_directory(dirs_().sys.join("webview")); }
            let w = b.build()?;
            if let Some(ic) = app.default_window_icon() { let _ = w.set_icon(ic.clone()); }
            Ok(())
        })
        .on_window_event(|w, e| match e {
            WindowEvent::CloseRequested { api, .. } => {
                // a felület dönt (nem mentett program → kérdés); ha 4 mp-en belül újra bezárnák, bezár
                let t = now_ms();
                if !CLOSE_OK.load(Ordering::SeqCst) && t.saturating_sub(LAST_CLOSE.swap(t, Ordering::SeqCst)) > 4000 {
                    api.prevent_close();
                    let _ = w.emit("chipline-close", ());
                }
            }
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                // behúzott fájl: a mappája engedélyt kap (a felhasználó maga húzta be)
                for p in paths { if p.is_file() { if let Some(d) = p.parent() { approve(d); } } }
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("a program nem indult el");
}
