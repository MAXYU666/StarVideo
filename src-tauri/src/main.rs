#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::borrow::Cow;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use tauri::http::{Response, StatusCode};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

/* ---------------- 工具函数 ---------------- */

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0usize;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn mime_for(p: &str) -> &'static str {
    let ext = p.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "mov" => "video/quicktime",
        "avi" => "video/x-msvideo",
        "ts" => "video/mp2t",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "flac" => "audio/flac",
        "wav" => "audio/wav",
        "ogg" | "opus" => "audio/ogg",
        "aac" => "audio/aac",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

fn empty(status: u16) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_REQUEST))
        .header("Access-Control-Allow-Origin", "*")
        .body(Cow::Owned(Vec::new()))
        .unwrap()
}

/// 单次响应最大字节数，避免把几个 G 的片子一次性读进内存
const MAX_CHUNK: u64 = 4 * 1024 * 1024;

/// 带 Range 支持的文件响应：视频拖动进度条依赖它
fn serve(path: &Path, range: Option<(u64, Option<u64>)>) -> Response<Cow<'static, [u8]>> {
    let mut f = match File::open(path) {
        Ok(f) => f,
        Err(_) => return empty(404),
    };
    let size = f.metadata().map(|m| m.len()).unwrap_or(0);
    if size == 0 {
        return empty(404);
    }
    let mime = mime_for(&path.to_string_lossy());

    let start = match range {
        Some((s, _)) => s.min(size - 1),
        None => 0,
    };
    let want_end = match range {
        Some((_, Some(e))) => e.min(size - 1),
        _ => size - 1,
    };
    let end = want_end.min(start + MAX_CHUNK - 1).min(size - 1);
    let len = end.saturating_sub(start) + 1;
    let partial = !(start == 0 && end == size - 1);

    let mut buf = vec![0u8; len as usize];
    if f.seek(SeekFrom::Start(start)).is_err() {
        return empty(500);
    }
    if f.read_exact(&mut buf).is_err() {
        return empty(500);
    }

    let mut builder = Response::builder()
        .status(StatusCode::from_u16(if partial { 206 } else { 200 }).unwrap())
        .header("Content-Type", mime)
        .header("Accept-Ranges", "bytes")
        .header("Content-Length", len.to_string())
        .header("Access-Control-Allow-Origin", "*")
        .header("Cache-Control", "no-store");
    if partial {
        builder = builder.header("Content-Range", format!("bytes {}-{}/{}", start, end, size));
    }
    builder.body(Cow::Owned(buf)).unwrap()
}

fn parse_range(v: Option<&str>) -> Option<(u64, Option<u64>)> {
    let s = v?;
    let s = s.trim();
    let rest = s.strip_prefix("bytes=")?;
    let mut parts = rest.splitn(2, '-');
    let a = parts.next().unwrap_or("").trim();
    let b = parts.next().unwrap_or("").trim();
    let start = a.parse::<u64>().ok()?;
    let end = if b.is_empty() { None } else { b.parse::<u64>().ok() };
    Some((start, end))
}

fn app_dir() -> PathBuf {
    let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(base).join("星星视频");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn state_file() -> PathBuf {
    app_dir().join("state.v3.json")
}

/// 极简 base64 解码（前端把 canvas / 文件内容用 base64 递过来）
fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let mut out: Vec<u8> = Vec::with_capacity(s.len() * 3 / 4 + 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => break,
            b'\n' | b'\r' | b' ' | b'\t' => continue,
            _ => return None,
        } as u32;
        buf = (buf << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1u32 << bits) - 1;
        }
    }
    Some(out)
}

/// 2026-12-16 01:23:45 这种时间戳（本地时区按 UTC+8 近似）
fn stamp() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0) as i64
        + 8 * 3600;
    let days = secs.div_euclid(86400);
    let rem = secs.rem_euclid(86400);
    // Howard Hinnant civil_from_days
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!(
        "{:04}{:02}{:02}_{:02}{:02}{:02}",
        y,
        m,
        d,
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/* ---------------- 命令 ---------------- */

#[tauri::command]
async fn pick_media() -> Vec<String> {
    let files = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("选择视频或音频")
            .add_filter(
                "视频 / 音频",
                &[
                    "mp4", "m4v", "mov", "mkv", "webm", "ogv", "avi", "flv", "wmv", "ts", "m2ts",
                    "mts", "mpg", "mpeg", "vob", "3gp", "3g2", "rm", "rmvb", "asf", "divx", "f4v",
                    "ogm", "mp3", "m4a", "flac", "wav", "aac", "ogg", "opus", "wma", "ape",
                    "aiff", "ac3", "dts", "mka", "wv",
                ],
            )
            .add_filter("所有文件", &["*"])
            .pick_files()
            .unwrap_or_default()
    })
    .await
    .unwrap_or_default();
    files
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect()
}

#[tauri::command]
async fn pick_folder() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("选择文件夹（会递归收集里面的音视频）")
            .pick_folder()
            .map(|p| p.to_string_lossy().to_string())
    })
    .await
    .unwrap_or(None)
}

#[tauri::command]
async fn pick_subtitle() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("选择字幕文件")
            .add_filter("字幕", &["srt", "ass", "ssa", "vtt"])
            .pick_file()
            .map(|p| p.to_string_lossy().to_string())
    })
    .await
    .unwrap_or(None)
}

#[tauri::command]
fn load_state() -> String {
    std::fs::read_to_string(state_file()).unwrap_or_else(|_| "{}".to_string())
}

#[tauri::command]
fn save_state(data: String) {
    let _ = std::fs::write(state_file(), data);
}

#[tauri::command]
fn exists(path: String) -> bool {
    Path::new(&path).exists()
}

#[tauri::command]
fn file_size(path: String) -> u64 {
    std::fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

#[tauri::command]
fn read_file_b64(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err("file too big".into());
    }
    const TBL: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TBL[(n >> 18 & 63) as usize] as char);
        out.push(TBL[(n >> 12 & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TBL[(n >> 6 & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TBL[(n & 63) as usize] as char } else { '=' });
    }
    Ok(out)
}

/// 找同目录的同名字幕
#[tauri::command]
fn find_sub(path: String) -> Option<String> {
    let p = PathBuf::from(&path);
    let dir = p.parent()?.to_path_buf();
    let stem = p.file_stem()?.to_string_lossy().to_string();
    for ext in ["srt", "ass", "ssa", "vtt", "SRT", "ASS", "SSA", "VTT"] {
        let cand = dir.join(format!("{}.{}", stem, ext));
        if cand.is_file() {
            return Some(cand.to_string_lossy().to_string());
        }
    }
    // 子目录 Subs / subs / 字幕
    for sub in ["Subs", "subs", "字幕", "Subtitles"] {
        let d = dir.join(sub);
        if let Ok(rd) = std::fs::read_dir(&d) {
            for e in rd.flatten() {
                let q = e.path();
                let name = q.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                let e_ext = q.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                if ["srt", "ass", "ssa", "vtt"].contains(&e_ext.as_str()) && name.contains(&stem.to_lowercase()) {
                    return Some(q.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

/// 递归扫描文件夹里的音视频（最多 3000 个）
#[tauri::command]
fn scan_dir(path: String) -> Vec<String> {
    fn walk(dir: &Path, depth: u32, out: &mut Vec<String>) {
        if depth > 4 || out.len() >= 3000 {
            return;
        }
        let rd = match std::fs::read_dir(dir) {
            Ok(r) => r,
            Err(_) => return,
        };
        let mut subs: Vec<PathBuf> = Vec::new();
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                subs.push(p);
            } else if p.is_file() {
                let ext = p
                    .extension()
                    .map(|s| s.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                if [
                    "mp4", "m4v", "mov", "mkv", "webm", "ogv", "avi", "flv", "wmv", "ts", "m2ts",
                    "mts", "mpg", "mpeg", "vob", "3gp", "3g2", "rm", "rmvb", "asf", "divx", "f4v",
                    "ogm", "mp3", "m4a", "flac", "wav", "aac", "ogg", "opus", "wma", "ape",
                    "aiff", "ac3", "dts", "mka", "wv",
                ]
                .contains(&ext.as_str())
                {
                    out.push(p.to_string_lossy().to_string());
                }
            }
        }
        subs.sort();
        for d in subs {
            walk(&d, depth + 1, out);
        }
    }
    let mut out = Vec::new();
    walk(Path::new(&path), 0, &mut out);
    out.sort();
    out
}

/// 截图 → 图片\星星视频\
#[tauri::command]
fn save_shot(data: String) -> Result<String, String> {
    let bytes = b64_decode(&data).ok_or("bad base64")?;
    let home = std::env::var("USERPROFILE").map_err(|e| e.to_string())?;
    let dir = PathBuf::from(home).join("Pictures").join("星星视频");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("截图_{}.png", stamp()));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().to_string())
}

/// 播放列表缩略图 → %APPDATA%\星星视频\thumbs\
#[tauri::command]
fn save_thumb(key: String, data: String) -> Result<String, String> {
    let bytes = b64_decode(&data).ok_or("bad base64")?;
    let safe: String = key.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    if safe.is_empty() {
        return Err("bad key".into());
    }
    let dir = app_dir().join("thumbs");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}.jpg", safe));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().to_string())
}

/// 批量保存进度条悬停预览帧（一部片子一组，只落一次盘）
#[tauri::command]
fn save_frames(key: String, frames: Vec<String>) -> Result<Vec<String>, String> {
    let safe: String = key.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    if safe.is_empty() {
        return Err("bad key".into());
    }
    let dir = app_dir().join("frames").join(&safe);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut out: Vec<String> = Vec::with_capacity(frames.len());
    for (i, d) in frames.iter().enumerate() {
        let bytes = match b64_decode(d) {
            Some(b) if !b.is_empty() => b,
            _ => continue,
        };
        let f = dir.join(format!("{:02}.jpg", i));
        std::fs::write(&f, bytes).map_err(|e| e.to_string())?;
        out.push(f.to_string_lossy().to_string());
    }
    if out.is_empty() {
        return Err("empty".into());
    }
    Ok(out)
}

/// 在资源管理器里定位这个文件
#[tauri::command]
fn reveal(path: String) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", path))
            .creation_flags(0x0800_0000)
            .spawn();
    }
}

/// 双击关联文件 / 右键「用星星视频播放」时，把命令行里的路径交给前端
#[tauri::command]
fn startup_files() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for arg in std::env::args().skip(1) {
        let p = PathBuf::from(&arg);
        if p.is_file() {
            out.push(arg);
        } else if p.is_dir() {
            if let Ok(rd) = std::fs::read_dir(&p) {
                let mut inner: Vec<String> = rd
                    .flatten()
                    .map(|e| e.path())
                    .filter(|q| q.is_file())
                    .map(|q| q.to_string_lossy().to_string())
                    .collect();
                inner.sort();
                out.extend(inner);
            }
        }
    }
    out
}

/* ---------------- 格式兼容层（FFmpeg） ----------------
   思路：能直接播的格式直通；WebView2 放不了的容器/编码，
   先用 ffmpeg -c copy 转封装（几秒），编码也不支持时才转码。
   产物落在 %APPDATA%\星星视频\cache，按 路径+大小+修改时间 命中缓存秒开。 */

use std::collections::HashMap;
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// 找 ffmpeg：安装目录\bin\ffmpeg.exe → 安装目录\ffmpeg.exe → 系统 PATH
fn ffmpeg_path() -> Option<PathBuf> {
    let d = exe_dir();
    for c in [d.join("bin").join("ffmpeg.exe"), d.join("ffmpeg.exe")] {
        if c.is_file() {
            return Some(c);
        }
    }
    if let Ok(path) = std::env::var("PATH") {
        for seg in path.split(';') {
            if seg.trim().is_empty() {
                continue;
            }
            let p = Path::new(seg).join("ffmpeg.exe");
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn compat_cache_dir() -> PathBuf {
    let d = app_dir().join("cache");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn fnv1a(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

fn cache_key(path: &str) -> String {
    let md = std::fs::metadata(path).ok();
    let size = md.as_ref().map(|m| m.len()).unwrap_or(0);
    let mt = md
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{:x}", fnv1a(&format!("{}|{}|{}", path, size, mt)))
}

fn json_str(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 2);
    o.push('"');
    for ch in s.chars() {
        match ch {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

/// 一条音轨或一条字幕轨（ord = 同类轨道里的第几条，直接对应 -map 0:a:N / 0:s:N）
#[derive(Clone, Default)]
struct TrackInfo {
    ord: u32,
    codec: String,
    lang: String,
    title: String,
}

struct MediaInfo {
    container: String,
    vcodec: String,
    acodec: String,
    dur: f64,
    audios: Vec<TrackInfo>,
    subs: Vec<TrackInfo>,
}

fn probe(ff: &Path, path: &str) -> MediaInfo {
    let mut cmd = Command::new(ff);
    cmd.args(["-hide_banner", "-i", path]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let text = cmd
        .output()
        .map(|o| String::from_utf8_lossy(&o.stderr).to_string())
        .unwrap_or_default();
    let mut m = MediaInfo {
        container: "?".into(),
        vcodec: String::new(),
        acodec: String::new(),
        dur: 0.0,
        audios: Vec::new(),
        subs: Vec::new(),
    };
    for line in text.lines() {
        let l = line.trim();
        if let Some(rest) = l.strip_prefix("Duration: ") {
            let t = rest.split(',').next().unwrap_or("").trim();
            let parts: Vec<&str> = t.split(':').collect();
            if parts.len() == 3 {
                let h: f64 = parts[0].parse().unwrap_or(0.0);
                let mi: f64 = parts[1].parse().unwrap_or(0.0);
                let se: f64 = parts[2].parse().unwrap_or(0.0);
                m.dur = h * 3600.0 + mi * 60.0 + se;
            }
        }
        if l.starts_with("Input #0,") {
            m.container = l
                .trim_start_matches("Input #0,")
                .trim()
                .split(',')
                .next()
                .unwrap_or("?")
                .trim()
                .to_string();
        }
        let is_v = l.contains("Stream #") && l.contains(": Video: ");
        let is_a = l.contains("Stream #") && l.contains(": Audio: ");
        if is_v && m.vcodec.is_empty() {
            m.vcodec = l
                .split(": Video: ")
                .nth(1)
                .unwrap_or("")
                .split(|c| c == ' ' || c == ',' || c == '(')
                .next()
                .unwrap_or("")
                .to_string();
        }
        if is_a && m.acodec.is_empty() {
            m.acodec = l
                .split(": Audio: ")
                .nth(1)
                .unwrap_or("")
                .split(|c| c == ' ' || c == ',' || c == '(')
                .next()
                .unwrap_or("")
                .to_string();
        }

        // 逐条记录音轨 / 字幕轨，供播放器切音轨、抽内嵌字幕
        let is_s = l.contains("Stream #") && l.contains(": Subtitle: ");
        if is_a || is_s {
            let ord = if is_a { m.audios.len() as u32 } else { m.subs.len() as u32 };
            let raw = if is_a {
                l.split(": Audio: ").nth(1).unwrap_or("")
            } else {
                l.split(": Subtitle: ").nth(1).unwrap_or("")
            };
            let codec = raw
                .split(|c| c == ' ' || c == ',' || c == '(')
                .next()
                .unwrap_or("")
                .to_string();
            // 语言写在流号后的括号里：Stream #0:1(chi)
            let mut lang = String::new();
            if let Some(i) = l.find("#0:") {
                let rest = &l[i + 3..];
                if let Some(open) = rest.find('(') {
                    if let Some(close) = rest[open..].find(')') {
                        let inner = &rest[open + 1..open + close];
                        if inner.len() <= 4 && !inner.contains(':') && !inner.is_empty() {
                            lang = inner.to_string();
                        }
                    }
                }
            }
            let mut title = String::new();
            if let Some(i) = l.find("(title:") {
                let rest = &l[i + 7..];
                if let Some(j) = rest.find(')') {
                    title = rest[..j].trim().to_string();
                }
            }
            let t = TrackInfo {
                ord,
                codec,
                lang,
                title,
            };
            if is_a {
                m.audios.push(t);
            } else {
                m.subs.push(t);
            }
        }
    }
    m
}

#[derive(Clone, Default)]
struct Job {
    state: String,
    pct: u32,
    out: String,
    mode: String,
    detail: String,
}

static JOBS: OnceLock<Mutex<HashMap<String, Job>>> = OnceLock::new();
fn jobs() -> &'static Mutex<HashMap<String, Job>> {
    JOBS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[tauri::command]
fn compat_ready() -> bool {
    ffmpeg_path().is_some()
}

/// 兼容层调试日志：只在 debug 构建里落盘，发布版一行都不写
fn clog(_s: &str) {
    #[cfg(debug_assertions)]
    {
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(app_dir().join("compat.log"))
        {
            let _ = writeln!(f, "{}", _s);
        }
    }
}

#[tauri::command]
fn dbg(msg: String) {
    clog(&format!("[js] {}", msg));
}
/// 探测一个文件：容器 / 视频编码 / 音频编码 / 时长
#[tauri::command]
fn probe_media(path: String) -> String {
    match ffmpeg_path() {
        Some(ff) => {
            let m = probe(&ff, &path);
            format!(
                "{{\"container\":{},\"vcodec\":{},\"acodec\":{},\"dur\":{:.2}}}",
                json_str(&m.container),
                json_str(&m.vcodec),
                json_str(&m.acodec),
                m.dur
            )
        }
        None => "{\"container\":\"\",\"vcodec\":\"\",\"acodec\":\"\",\"dur\":0}".into(),
    }
}

/// 解码缓存上限：超过就开始按最久未用淘汰（留 10% 余量，避免频繁删）
const CACHE_LIMIT: u64 = 6 * 1024 * 1024 * 1024;

fn cache_stat() -> (u64, usize) {
    let mut total = 0u64;
    let mut n = 0usize;
    for e in std::fs::read_dir(compat_cache_dir()).into_iter().flatten().flatten() {
        if let Ok(md) = e.metadata() {
            if md.is_file() {
                total += md.len();
                n += 1;
            }
        }
    }
    (total, n)
}

/// 超过上限就删最旧的文件（正在写的 .part 一律不碰）
fn cache_sweep() {
    let dir = compat_cache_dir();
    let mut files: Vec<(u64, u64, PathBuf)> = Vec::new();
    let mut total = 0u64;
    for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        let p = e.path();
        let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if name.contains(".part.") {
            continue;
        }
        if let Ok(md) = e.metadata() {
            if md.is_file() {
                let mt = md
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                total += md.len();
                files.push((mt, md.len(), p));
            }
        }
    }
    if total <= CACHE_LIMIT {
        return;
    }
    files.sort();
    let target = CACHE_LIMIT / 10 * 9;
    let mut left = total;
    for (_, size, p) in files {
        if left <= target {
            break;
        }
        if std::fs::remove_file(&p).is_ok() {
            left = left.saturating_sub(size);
        }
    }
}

#[tauri::command]
fn cache_info() -> String {
    let (bytes, n) = cache_stat();
    format!(
        "{{\"bytes\":{},\"count\":{},\"limit\":{}}}",
        bytes, n, CACHE_LIMIT
    )
}

#[tauri::command]
fn cache_clear() -> String {
    let dir = compat_cache_dir();
    for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        let p = e.path();
        let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if !name.contains(".part.") {
            let _ = std::fs::remove_file(&p);
        }
    }
    cache_info()
}

#[tauri::command]
fn cache_reveal() -> String {
    compat_cache_dir().to_string_lossy().to_string()
}

/// 打开系统「默认应用」页：Windows 不允许程序自己抢默认，只能把人送到设置里点一下
#[tauri::command]
fn open_default_apps() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let r = Command::new("cmd")
            .args(["/c", "start", "", "ms-settings:defaultapps"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        return match r {
            Ok(_) => Ok(()),
            Err(_) => Err("打不开系统设置".into()),
        };
    }
    #[cfg(not(windows))]
    Err("仅支持 Windows".into())
}

/// 列出文件的音轨 / 字幕轨
#[tauri::command]
fn media_tracks(path: String) -> String {
    let empty = "{\"audios\":[],\"subs\":[]}".to_string();
    let ff = match ffmpeg_path() {
        Some(f) => f,
        None => return empty,
    };
    let m = probe(&ff, &path);
    let dump = |list: &Vec<TrackInfo>| -> String {
        let mut o = String::new();
        for (i, t) in list.iter().enumerate() {
            if i > 0 {
                o.push(',');
            }
            o.push_str(&format!(
                "{{\"ord\":{},\"codec\":{},\"lang\":{},\"title\":{}}}",
                t.ord,
                json_str(&t.codec),
                json_str(&t.lang),
                json_str(&t.title)
            ));
        }
        o
    };
    format!(
        "{{\"audios\":[{}],\"subs\":[{}]}}",
        dump(&m.audios),
        dump(&m.subs)
    )
}

/// 把内嵌字幕抽成 .ass 交给前端解析（图形字幕抽不出来，会如实报错）
#[tauri::command]
fn extract_sub(path: String, ord: u32) -> Result<String, String> {
    let ff = ffmpeg_path().ok_or("缺少解码组件")?;
    let dir = compat_cache_dir();
    let key = cache_key(&path);
    let out = dir.join(format!("{}_s{}.ass", key, ord));
    if out.is_file() && std::fs::metadata(&out).map(|m| m.len() > 32).unwrap_or(false) {
        return Ok(out.to_string_lossy().to_string());
    }
    let tmp = dir.join(format!("{}_s{}.part.ass", key, ord));
    let _ = std::fs::remove_file(&tmp);
    let mut cmd = Command::new(&ff);
    cmd.args([
        "-hide_banner",
        "-y",
        "-i",
        &path,
        "-map",
        &format!("0:s:{}", ord),
        "-c:s",
        "ass",
        &tmp.to_string_lossy().to_string(),
    ]);
    cmd.stdout(Stdio::null());
    cmd.stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let ok = cmd.status().map(|s| s.success()).unwrap_or(false);
    if !ok || std::fs::metadata(&tmp).map(|m| m.len() <= 32).unwrap_or(true) {
        let _ = std::fs::remove_file(&tmp);
        return Err("这条字幕是图形字幕（PGS / DVD），暂时抽不出来".into());
    }
    std::fs::rename(&tmp, &out).map_err(|e| e.to_string())?;
    Ok(out.to_string_lossy().to_string())
}

/// 返回一个能喂给 <video> 的本地文件路径；需要转换时先起任务，前端轮询 prep_status
#[tauri::command]
fn prepare_play(path: String, force: Option<bool>, audio: Option<u32>) -> Result<String, String> {
    let force = force.unwrap_or(false);
    let a_idx = audio.unwrap_or(0);
    clog(&format!("prepare path={} force={} audio={}", path, force, a_idx));
    let key = format!("{}a{}", cache_key(&path), a_idx);
    let dir = compat_cache_dir();
    cache_sweep();

    // 之前转过 → 直接命中
    for e in ["mp4", "webm", "m4a"] {
        let c = dir.join(format!("{}.{}", key, e));
        if c.is_file() && std::fs::metadata(&c).map(|m| m.len() > 8192).unwrap_or(false) {
            if !force {
                return Ok(format!(
                    "{{\"mode\":\"cached\",\"out\":{},\"key\":\"{}\",\"state\":\"done\"}}",
                    json_str(&c.to_string_lossy()),
                    key
                ));
            }
            let _ = std::fs::remove_file(&c);
        }
    }

    // WebView2 原生就认的格式，先直通；真放不出来前端再 force 一次
    let ext = path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    let direct = [
        "mp4", "m4v", "mov", "webm", "ogv", "ogg", "mp3", "m4a", "flac", "wav", "aac", "opus",
    ];
    if !force && direct.contains(&ext.as_str()) {
        return Ok(format!(
            "{{\"mode\":\"direct\",\"out\":{},\"key\":\"{}\",\"state\":\"done\"}}",
            json_str(&path),
            key
        ));
    }

    let ff = ffmpeg_path().ok_or("缺少解码组件")?;
    let info = probe(&ff, &path);

    let v = info.vcodec.to_ascii_lowercase();
    let a = info.acodec.to_ascii_lowercase();
    let v_ok = ["h264", "av1", "vp8", "vp9"].contains(&v.as_str()) || v.is_empty();
    let a_ok = ["aac", "mp3", "opus", "vorbis", "flac", ""].contains(&a.as_str());
    let remux = !force && v_ok && a_ok;
    let webm = v == "vp8" || v == "vp9" || a == "opus" || a == "vorbis";
    let out_ext = if v.is_empty() {
        "m4a"
    } else if webm {
        "webm"
    } else {
        "mp4"
    };
    let out = dir.join(format!("{}.{}", key, out_ext));
    // 先写临时文件，成功后再改名：避免半成品被当成缓存，也避免播放器读到写了一半的文件
    let tmp_out = dir.join(format!("{}.part.{}", key, out_ext));

    let mut args: Vec<String> = vec![
        "-hide_banner".into(),
        "-y".into(),
        "-i".into(),
        path.clone(),
    ];
    // 显式指定要哪条音轨：不写 -map 时 ffmpeg 只挑一条，双语音轨的剧集会丢另一条
    if v.is_empty() {
        args.push("-map".into());
        args.push(format!("0:a:{}", a_idx));
    } else {
        args.push("-map".into());
        args.push("0:v:0".into());
        args.push("-map".into());
        args.push(format!("0:a:{}?", a_idx));
    }
    if remux {
        args.push("-c".into());
        args.push("copy".into());
        if out_ext == "mp4" {
            args.push("-movflags".into());
            args.push("+faststart".into());
        }
    } else if v.is_empty() {
        args.push("-vn".into());
        args.push("-c:a".into());
        args.push("aac".into());
        args.push("-b:a".into());
        args.push("192k".into());
    } else {
        args.push("-c:v".into());
        args.push("libx264".into());
        args.push("-preset".into());
        args.push("veryfast".into());
        args.push("-crf".into());
        args.push("21".into());
        args.push("-pix_fmt".into());
        args.push("yuv420p".into());
        if info.dur > 90.0 {
            args.push("-vf".into());
            args.push("scale=min(1920\\,iw):-2".into());
        }
        args.push("-c:a".into());
        args.push("aac".into());
        args.push("-b:a".into());
        args.push("192k".into());
        args.push("-ac".into());
        args.push("2".into());
        if out_ext == "mp4" {
            args.push("-movflags".into());
            args.push("+faststart".into());
        }
    }
    args.push("-progress".into());
    args.push("pipe:1".into());
    args.push("-nostats".into());
    args.push("-loglevel".into());
    args.push("error".into());
    args.push(tmp_out.to_string_lossy().to_string());

    let mode = if remux { "remux" } else { "transcode" };
    let mode_label = mode_detail(mode);

    // 同一个 key 只允许有一个任务在跑：两个 ffmpeg 同时写一个文件会写出坏片
    {
        let mut j = jobs().lock().unwrap();
        if let Some(job) = j.get(&key) {
            if job.state == "running" {
                let res = format!(
                    "{{\"mode\":\"{}\",\"out\":{},\"key\":\"{}\",\"state\":\"running\",\"detail\":{}}}",
                    job.mode,
                    json_str(&job.out),
                    key,
                    json_str(&job.detail)
                );
                clog("dedupe running job");
                return Ok(res);
            }
        }
        j.insert(
            key.clone(),
            Job {
                state: "running".into(),
                pct: 0,
                out: out.to_string_lossy().to_string(),
                mode: mode.into(),
                detail: format!(
                    "{} · {}",
                    info.container,
                    if v.is_empty() { a.clone() } else { v.clone() }
                ),
            },
        );
    }

    let mut cmd = Command::new(&ff);
    cmd.args(&args).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            if let Ok(mut j) = jobs().lock() {
                if let Some(job) = j.get_mut(&key) {
                    job.state = "error".into();
                }
            }
            return Err(format!("解码组件启动失败：{}", e));
        }
    };
    let so = child.stdout.take();

    let k2 = key.clone();
    let dur = info.dur;
    let tmp_move = tmp_out.clone();
    let out_move = out.clone();
    std::thread::spawn(move || {
        use std::io::BufRead;
        if let Some(o) = so {
            for line in std::io::BufReader::new(o).lines().flatten() {
                if let Some(v) = line.strip_prefix("out_time_ms=") {
                    if let Ok(ms) = v.trim().parse::<f64>() {
                        let secs = ms / 1_000_000.0;
                        let pct = if dur > 0.1 {
                            ((secs / dur) * 100.0).clamp(0.0, 99.0) as u32
                        } else {
                            50
                        };
                        if let Ok(mut j) = jobs().lock() {
                            if let Some(job) = j.get_mut(&k2) {
                                job.pct = job.pct.max(pct);
                            }
                        }
                    }
                }
            }
        }
        let status = child.wait();
        let ok = matches!(status, Ok(s) if s.success());
        if ok {
            // 转换完成才把它变成正式缓存；失败就丢掉半成品
            if std::fs::rename(&tmp_move, &out_move).is_err() {
                let _ = std::fs::copy(&tmp_move, &out_move);
                let _ = std::fs::remove_file(&tmp_move);
            }
        } else {
            let _ = std::fs::remove_file(&tmp_move);
        }
        if let Ok(mut j) = jobs().lock() {
            if let Some(job) = j.get_mut(&k2) {
                if ok {
                    job.state = "done".into();
                    job.pct = 100;
                } else {
                    job.state = "error".into();
                    job.pct = 0;
                }
            }
        }
    });

    Ok(format!(
        "{{\"mode\":\"{}\",\"out\":{},\"key\":\"{}\",\"state\":\"running\",\"detail\":{}}}",
        mode,
        json_str(&out.to_string_lossy()),
        key,
        json_str(&mode_label)
    ))
}

fn mode_detail(mode: &str) -> String {
    if mode == "remux" {
        "转封装".into()
    } else {
        "转码".into()
    }
}

#[tauri::command]
fn prep_status(key: String) -> String {
    if let Ok(j) = jobs().lock() {
        if let Some(job) = j.get(&key) {
            return format!(                "{{\"state\":\"{}\",\"pct\":{},\"out\":{},\"mode\":\"{}\",\"detail\":{}}}",
                job.state,
                job.pct,
                json_str(&job.out),
                job.mode,
                json_str(&job.detail)
            );
        }
    }
    clog(&format!("status none key={}", key));
    "{\"state\":\"none\",\"pct\":0}".into()
}

/* ---------------- 入口 ---------------- */

fn main() {
    // 崩溃日志：万一炸了，至少留个线索
    std::panic::set_hook(Box::new(|info| {
        let dir = app_dir();
        let _ = std::fs::write(
            dir.join("crash.log"),
            format!(
                "{:?}\n{}\n",
                std::time::SystemTime::now(),
                info
            ),
        );
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let files: Vec<String> = argv
                .into_iter()
                .skip(1)
                .filter(|a| !a.starts_with('-'))
                .filter(|a| Path::new(a).exists())
                .collect();
            if !files.is_empty() {
                let _ = app.emit("open-files", files);
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            use tauri::{PhysicalPosition, PhysicalSize};

            // 键盘上的多媒体键：播放 / 暂停、上一首、下一首、停止
            for (code, action) in [
                (Code::MediaPlayPause, "toggle"),
                (Code::MediaTrackNext, "next"),
                (Code::MediaTrackPrevious, "prev"),
                (Code::MediaStop, "stop"),
            ] {
                let handle = app.handle().clone();
                let _ = app
                    .global_shortcut()
                    .on_shortcut(Shortcut::new(None, code), move |_app, _sc, ev| {
                        if ev.state() == ShortcutState::Pressed {
                            let _ = handle.emit("media-key", action);
                        }
                    });
            }

            if let Some(w) = app.get_webview_window("main") {
                if let Ok(Some(mon)) = w.current_monitor() {
                    let ms = mon.size();
                    let mp = mon.position();
                    let ww = (ms.width as f64 * 0.76).clamp(1000.0, 1560.0) as u32;
                    let wh = (ms.height as f64 * 0.80).clamp(620.0, 1040.0) as u32;
                    let _ = w.set_size(PhysicalSize::new(ww, wh));
                    let x = mp.x + ((ms.width as i32 - ww as i32) / 2).max(0);
                    let y = mp.y + ((ms.height as i32 - wh as i32) / 2).max(0);
                    let _ = w.set_position(PhysicalPosition::new(x, y));
                }
            }
            Ok(())
        })
        .register_uri_scheme_protocol("media", |_ctx, request| {
            let path_str = pct_decode(request.uri().path().trim_start_matches('/'));
            let range = parse_range(
                request
                    .headers()
                    .get("range")
                    .and_then(|v| v.to_str().ok()),
            );
            serve(Path::new(&path_str), range)
        })
        .invoke_handler(tauri::generate_handler![
            pick_media,
            pick_folder,
            pick_subtitle,
            load_state,
            save_state,
            exists,
            file_size,
            read_file_b64,
            find_sub,
            scan_dir,
            save_shot,
            save_thumb,
            save_frames,
            reveal,
            startup_files,
            compat_ready,
            dbg,
            probe_media,
            prepare_play,
            prep_status,
            media_tracks,
            extract_sub,
            cache_info,
            cache_clear,
            cache_reveal,
            open_default_apps
        ])
        .run(tauri::generate_context!())
        .expect("星星视频启动失败");
}
