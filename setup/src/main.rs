#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::Manager;

static PROG_I: AtomicU32 = AtomicU32::new(0);
static PROG_TOTAL: AtomicU32 = AtomicU32::new(6);
static PROG_LABEL: Mutex<Option<String>> = Mutex::new(None);

const APP_NAME: &str = "星星视频";
const APP_VER: &str = "5.2.0";
const APP_EXE: &[u8] = include_bytes!("../payload/星星视频.exe");
const README: &[u8] = include_bytes!("../payload/使用说明.txt");
const FFMPEG: &[u8] = include_bytes!("../payload/bin/ffmpeg.exe");

const EXTS: [&str; 37] = [
    ".mp4", ".m4v", ".mov", ".mkv", ".webm", ".ogv", ".avi", ".flv", ".wmv", ".ts", ".m2ts",
    ".mts", ".mpg", ".mpeg", ".vob", ".3gp", ".3g2", ".rm", ".rmvb", ".asf", ".divx", ".f4v",
    ".ogm", ".mp3", ".m4a", ".flac", ".wav", ".aac", ".ogg", ".opus", ".wma", ".ape", ".aiff",
    ".ac3", ".dts", ".mka", ".wv",
];

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[link(name = "shell32")]
extern "system" {
    fn IsUserAnAdmin() -> i32;
    fn ShellExecuteW(
        hwnd: *mut c_void,
        op: *const u16,
        file: *const u16,
        params: *const u16,
        dir: *const u16,
        show: i32,
    ) -> *mut c_void;
    fn SHChangeNotify(event: i32, flags: u32, item1: *const c_void, item2: *const c_void);
}

fn wide(s: &str) -> Vec<u16> {
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn is_admin() -> bool {
    unsafe { IsUserAnAdmin() != 0 }
}

/* ------------------------------------------------------------------ 模式 */

fn arg_has(flag: &str) -> bool {
    std::env::args().any(|a| a == flag)
}

fn arg_value(flag: &str) -> Option<String> {
    let args: Vec<String> = std::env::args().collect();
    args.iter()
        .position(|a| a == flag)
        .and_then(|i| args.get(i + 1).cloned())
}

fn uninstall_run_mode() -> bool {
    arg_has("--uninstall-run")
}

fn uninstall_mode() -> bool {
    if arg_has("--uninstall") {
        return true;
    }
    std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()))
        .map(|n| n.contains("卸载"))
        .unwrap_or(false)
}

/* --------------------------------------------------------------- 基础路径 */

fn default_dir() -> String {
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    format!("{}\\{}", pf, APP_NAME)
}

fn run_ps(script: &str) -> Result<(), String> {
    let path = std::env::temp_dir().join(format!("starvideo_{}.ps1", std::process::id()));
    // Windows PowerShell 5.1 读不带 BOM 的 UTF-8 脚本会把中文读成乱码，必须补 BOM
    let mut bytes: Vec<u8> = vec![0xEF, 0xBB, 0xBF];
    bytes.extend_from_slice(script.as_bytes());
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    let out = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&path)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&path);
    if !out.status.success() {
        let msg = String::from_utf8_lossy(&out.stderr).to_string();
        return Err(format!("系统脚本执行失败：{}", msg.trim()));
    }
    Ok(())
}

/// 一次性导入注册表（.reg 用 UTF-16LE 保存，中文才不乱码）
fn run_reg(content: &str) -> Result<(), String> {
    let path = std::env::temp_dir().join(format!("starvideo_{}.reg", std::process::id()));
    let mut bytes: Vec<u8> = vec![0xFF, 0xFE];
    for u in content.encode_utf16() {
        bytes.extend_from_slice(&u.to_le_bytes());
    }
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    let out = Command::new("reg")
        .arg("import")
        .arg(&path)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&path);
    if !out.status.success() {
        let msg = String::from_utf8_lossy(&out.stdout).to_string();
        return Err(format!("注册表写入失败：{}", msg.trim()));
    }
    Ok(())
}

fn reg_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// 快捷方式脚本（只做 .lnk，注册表交给 .reg 一次性导入，快得多）
fn shortcut_script(dir: &str, opts: &Opts) -> String {
    let dir = dir.replace('\'', "''");
    let mut s = String::new();
    s.push_str("$ErrorActionPreference = 'SilentlyContinue'\n");
    s.push_str(&format!("$name = '{}'\n", APP_NAME));
    s.push_str(&format!("$ver = '{}'\n", APP_VER));
    s.push_str(&format!("$dir = '{}'\n", dir));
    s.push_str("$exe = Join-Path $dir ($name + '.exe')\n$un = Join-Path $dir ('卸载 ' + $name + '.exe')\n");
    s.push_str(
        r#"
$ws = New-Object -ComObject WScript.Shell
function NewLn($path, $target, $desc) {
  $s = $ws.CreateShortcut($path)
  $s.TargetPath = $target
  $s.WorkingDirectory = $dir
  $s.IconLocation = "$target,0"
  $s.Description = $desc
  $s.Save()
}
"#,
    );

    if opts.desktop {
        s.push_str(
            r#"
$desk = Join-Path $env:PUBLIC 'Desktop'
New-Item -ItemType Directory -Force -Path $desk | Out-Null
NewLn (Join-Path $desk ($name + '.lnk')) $exe ($name + ' ' + $ver)
"#,
        );
    }

    if opts.start_menu {
        s.push_str(
            r#"
$sm = Join-Path $env:ProgramData ('Microsoft\Windows\Start Menu\Programs\' + $name)
New-Item -ItemType Directory -Force -Path $sm | Out-Null
NewLn (Join-Path $sm ($name + '.lnk')) $exe ($name + ' ' + $ver)
NewLn (Join-Path $sm ('卸载 ' + $name + '.lnk')) $un ('卸载 ' + $name)
"#,
        );
    }

    if opts.taskbar {
        s.push_str(
            r#"
$tb = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
New-Item -ItemType Directory -Force -Path $tb | Out-Null
NewLn (Join-Path $tb ($name + '.lnk')) $exe ($name + ' ' + $ver)
"#,
        );
    }
    s
}

/* ---------------------------------------------------------------- 注册表内容 */

fn reg_install_content(dir: &str, size_kb: u32, opts: &Opts) -> String {
    let exe = format!("{}\\{}.exe", dir, APP_NAME);
    let un = format!("{}\\卸载 {}.exe", dir, APP_NAME);
    let exe_r = reg_escape(&exe);
    let dir_r = reg_escape(dir);
    // .reg 文本里的引号必须转义成 \"，否则整行被注册表解析器丢弃，右键菜单会变成空命令
    let cmd_r = format!("\\\"{}\\\" \\\"%1\\\"", exe_r);
    let mut s = String::from("Windows Registry Editor Version 5.00\n\n");

    s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\StarVideo]\n");
    s.push_str(&format!("\"InstallDir\"=\"{}\"\n", dir_r));
    s.push_str(&format!("\"Version\"=\"{}\"\n\n", APP_VER));

    s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\StarVideo]\n");
    s.push_str(&format!("\"DisplayName\"=\"{} {}\"\n", APP_NAME, APP_VER));
    s.push_str(&format!("\"DisplayVersion\"=\"{}\"\n", APP_VER));
    s.push_str("\"Publisher\"=\"ZCY\"\n");
    s.push_str(&format!("\"DisplayIcon\"=\"{},0\"\n", exe_r));
    s.push_str(&format!("\"InstallLocation\"=\"{}\"\n", dir_r));
    s.push_str(&format!("\"EstimatedSize\"=dword:{:08x}\n", size_kb));
    s.push_str("\"NoModify\"=dword:00000001\n");
    s.push_str("\"NoRepair\"=dword:00000001\n");
    s.push_str(&format!("\"UninstallString\"=\"\\\"{}\\\" --uninstall\"\n", reg_escape(&un)));
    s.push_str(&format!("\"QuietUninstallString\"=\"\\\"{}\\\" --uninstall\"\n\n", reg_escape(&un)));

    s.push_str(&format!(
        "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\{}.exe]\n",
        APP_NAME
    ));
    s.push_str(&format!("@=\"{}\"\n", exe_r));
    s.push_str(&format!("\"Path\"=\"{}\"\n\n", dir_r));

    if opts.context_menu {
        for e in EXTS.iter() {
            s.push_str(&format!(
                "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\SystemFileAssociations\\{}\\shell\\StarVideo]\n",
                e
            ));
            s.push_str(&format!("@=\"用{}播放\"\n", APP_NAME));
            s.push_str(&format!("\"Icon\"=\"{},0\"\n", exe_r));
            s.push_str(&format!(
                "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\SystemFileAssociations\\{}\\shell\\StarVideo\\command]\n",
                e
            ));
            s.push_str(&format!("@=\"{}\"\n\n", cmd_r));
        }

        s.push_str(&format!(
            "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Applications\\{}.exe]\n",
            APP_NAME
        ));
        s.push_str(&format!("\"FriendlyAppName\"=\"{}\"\n\n", APP_NAME));
        s.push_str(&format!(
            "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Applications\\{}.exe\\shell\\open\\command]\n",
            APP_NAME
        ));
        s.push_str(&format!("@=\"{}\"\n\n", cmd_r));
        s.push_str(&format!(
            "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Applications\\{}.exe\\SupportedTypes]\n",
            APP_NAME
        ));
        for e in EXTS.iter() {
            s.push_str(&format!("\"{}\"=\"\"\n", e));
        }

        // 注册成系统「默认应用」候选：设置 → 应用 → 默认应用里能直接看到星星视频
        s.push_str("\n[HKEY_LOCAL_MACHINE\\SOFTWARE\\RegisteredApplications]\n");
        s.push_str(&format!(
            "\"{}\"=\"Software\\\\{}\\\\Capabilities\"\n\n",
            APP_NAME, APP_NAME
        ));
        s.push_str(&format!(
            "[HKEY_LOCAL_MACHINE\\SOFTWARE\\{}\\Capabilities]\n",
            APP_NAME
        ));
        s.push_str(&format!("\"ApplicationName\"=\"{}\"\n", APP_NAME));
        s.push_str(&format!(
            "\"ApplicationDescription\"=\"轻、快、好看的 Windows 视频播放器\"\n\n"
        ));
        s.push_str(&format!(
            "[HKEY_LOCAL_MACHINE\\SOFTWARE\\{}\\Capabilities\\FileAssociations]\n",
            APP_NAME
        ));
        for e in EXTS.iter() {
            s.push_str(&format!("\"{}\"=\"StarVideo.Media\"\n", e));
        }
        s.push('\n');
        s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\StarVideo.Media]\n");
        s.push_str("@=\"媒体文件\"\n");
        s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\StarVideo.Media\\DefaultIcon]\n");
        s.push_str(&format!("@=\"{},0\"\n", exe_r));
        s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\StarVideo.Media\\shell\\open\\command]\n");
        s.push_str(&format!("@=\"{}\"\n\n", cmd_r));
        s.push('\n');

        s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\shell\\StarVideo]\n");
        s.push_str(&format!("@=\"用{}打开\"\n", APP_NAME));
        s.push_str(&format!("\"Icon\"=\"{},0\"\n", exe_r));
        s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\shell\\StarVideo\\command]\n");
        s.push_str(&format!("@=\"\\\"{}\\\" \\\"%V\\\"\"\n", exe_r));
    }
    s
}

fn reg_uninstall_content() -> String {
    let mut s = String::from("Windows Registry Editor Version 5.00\n\n");
    s.push_str("[-HKEY_LOCAL_MACHINE\\SOFTWARE\\StarVideo]\n\n");
    s.push_str("[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\StarVideo]\n\n");
    s.push_str(&format!(
        "[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\{}.exe]\n\n",
        APP_NAME
    ));
    for e in EXTS.iter() {
        s.push_str(&format!(
            "[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\SystemFileAssociations\\{}\\shell\\StarVideo]\n",
            e
        ));
    }
    s.push('\n');
    s.push_str(&format!(
        "[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Applications\\{}.exe]\n\n",
        APP_NAME
    ));
    s.push_str("[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\shell\\StarVideo]\n\n");
    s.push_str("[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\StarVideo.Media]\n\n");
    s.push_str(&format!(
        "[-HKEY_LOCAL_MACHINE\\SOFTWARE\\{}\\Capabilities]\n\n",
        APP_NAME
    ));
    s.push_str("[HKEY_LOCAL_MACHINE\\SOFTWARE\\RegisteredApplications]\n");
    s.push_str(&format!("\"{}\"=-\n", APP_NAME));
    s
}

fn uninstall_script(dir: &str, purge: bool) -> String {
    let dir = dir.replace('\'', "''");
    let mut s = String::new();
    s.push_str("$ErrorActionPreference = 'SilentlyContinue'\n");
    s.push_str(&format!("$name = '{}'\n", APP_NAME));
    s.push_str(&format!("$dir = '{}'\n", dir));
    s.push_str(
        r#"
$desk = Join-Path $env:PUBLIC 'Desktop'
Remove-Item (Join-Path $desk ($name + '.lnk')) -Force
$sm = Join-Path $env:ProgramData ('Microsoft\Windows\Start Menu\Programs\' + $name)
Remove-Item $sm -Recurse -Force
$tb = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
Remove-Item (Join-Path $tb ($name + '.lnk')) -Force
"#,
    );
    if purge {
        s.push_str("Remove-Item (Join-Path $env:APPDATA $name) -Recurse -Force\n");
    }
    s
}

/* ------------------------------------------------------------------ 安装 */

#[derive(serde::Deserialize, Clone)]
pub struct Opts {
    dir: String,
    desktop: bool,
    start_menu: bool,
    taskbar: bool,
    context_menu: bool,
}

fn set_step(i: u32, total: u32, label: &str) {
    PROG_TOTAL.store(total, Ordering::SeqCst);
    PROG_I.store(i, Ordering::SeqCst);
    if let Ok(mut g) = PROG_LABEL.lock() {
        *g = Some(label.to_string());
    }
    std::thread::sleep(std::time::Duration::from_millis(110));
}

#[tauri::command]
fn install_status() -> serde_json::Value {
    let label = PROG_LABEL
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .unwrap_or_else(|| "准备中".into());
    serde_json::json!({
        "i": PROG_I.load(Ordering::SeqCst),
        "total": PROG_TOTAL.load(Ordering::SeqCst),
        "label": label
    })
}

#[tauri::command]
async fn do_install(_app: tauri::AppHandle, opts: Opts) -> Result<(), String> {
    let dir = PathBuf::from(&opts.dir);
    if opts.dir.trim().is_empty() {
        return Err("请选择安装位置".into());
    }
    let total = 6u32;

    // 快捷方式脚本要起一个 PowerShell，最慢，进门就并行跑起来
    let ps_dir = opts.dir.clone();
    let ps_opts = opts.clone();
    let ps_job = std::thread::spawn(move || run_ps(&shortcut_script(&ps_dir, &ps_opts)));

    set_step(1, total, "创建安装目录");
    std::fs::create_dir_all(&dir).map_err(|e| format!("无法创建目录：{}", e))?;

    set_step(2, total, "关闭正在运行的旧版本");
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "星星视频.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    std::thread::sleep(std::time::Duration::from_millis(320));

    set_step(3, total, "写入播放器与解码组件");
    let exe_path = dir.join(format!("{}.exe", APP_NAME));
    std::fs::write(&exe_path, APP_EXE).map_err(|e| format!("写入失败：{}", e))?;
    std::fs::write(dir.join("使用说明.txt"), README).map_err(|e| e.to_string())?;
    let bin_dir = dir.join("bin");
    std::fs::create_dir_all(&bin_dir).map_err(|e| format!("无法创建解码目录：{}", e))?;
    std::fs::write(bin_dir.join("ffmpeg.exe"), FFMPEG)
        .map_err(|e| format!("写入解码组件失败：{}", e))?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    std::fs::copy(&me, dir.join(format!("卸载 {}.exe", APP_NAME)))
        .map_err(|e| format!("复制卸载程序失败：{}", e))?;

    set_step(4, total, "注册系统信息");
    let size_kb = (APP_EXE.len() + README.len() + FFMPEG.len()) as u32 / 1024 + 1024;
    run_reg(&reg_install_content(&opts.dir, size_kb, &opts))?;

    set_step(5, total, "创建快捷方式");
    let ps_res = ps_job.join().unwrap_or_else(|_| Err("快捷方式脚本异常".into()));
    ps_res?;
    // 通知资源管理器刷新图标/任务栏固定项（比在 PowerShell 里现编译 C# 快得多）
    unsafe {
        SHChangeNotify(0x0800_0000u32 as i32, 0, std::ptr::null(), std::ptr::null());
    }
    if opts.desktop {
        let public_desk = std::env::var("PUBLIC")
            .map(|p| format!("{}\\Desktop\\{}.lnk", p, APP_NAME))
            .unwrap_or_default();
        if !public_desk.is_empty() && !Path::new(&public_desk).exists() {
            return Err("桌面快捷方式创建失败，请检查系统权限".into());
        }
    }

    set_step(6, total, "完成");
    Ok(())
}

/* ------------------------------------------------------------------ 卸载 */

#[tauri::command]
async fn do_uninstall(_app: tauri::AppHandle, dir: String, purge: bool) -> Result<(), String> {
    set_step(1, 3, "关闭正在运行的程序");
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "星星视频.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    std::thread::sleep(std::time::Duration::from_millis(280));

    set_step(2, 3, "清理快捷方式与注册表");
    run_reg(&reg_uninstall_content())?;
    run_ps(&uninstall_script(&dir, purge))?;

    set_step(3, 3, "完成");
    Ok(())
}

/* -------------------------------------------------------- 卸载接管（自删除） */

fn spawn_uninstall_worker(dir: &str, purge: bool) {
    let me = match std::env::current_exe() {
        Ok(p) => p,
        Err(_) => return,
    };
    let tmp = std::env::temp_dir().join(format!("starvideo_un_{}.exe", std::process::id()));
    if std::fs::copy(&me, &tmp).is_err() {
        return;
    }
    let _ = Command::new(&tmp)
        .args([
            "--uninstall-run",
            "--dir",
            dir,
            if purge { "--purge" } else { "--keep-data" },
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

#[tauri::command]
fn spawn_uninstall_worker_cmd(app: tauri::AppHandle, dir: String, purge: bool) {
    let _ = app;
    spawn_uninstall_worker(&dir, purge);
    std::process::exit(0);
}

/* ---------------------------------------------------------------- 其它命令 */

#[tauri::command]
fn pick_dir(start: String) -> Option<String> {
    let mut dlg = rfd::FileDialog::new().set_title("选择安装位置");
    let p = Path::new(&start);
    if p.exists() {
        dlg = dlg.set_directory(p);
    }
    dlg.pick_folder()
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn launch_app(dir: String) {
    let exe = Path::new(&dir).join(format!("{}.exe", APP_NAME));
    let _ = Command::new(exe)
        .current_dir(&dir)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

#[tauri::command]
fn open_dir(dir: String) {
    let _ = Command::new("explorer").arg(dir).spawn();
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn win_min(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn preflight() -> serde_json::Value {
    serde_json::json!({
        "admin": is_admin(),
        "mode": if uninstall_mode() { "uninstall" } else { "install" },
        "dir": default_dir(),
        "name": APP_NAME,
        "ver": APP_VER,
        "hasOld": Path::new(&default_dir()).join(format!("{}.exe", APP_NAME)).exists()
    })
}

/* -------------------------------------------------------------------- 入口 */

fn main() {
    // 卸载接管进程：不建界面，清理完自删
    if uninstall_run_mode() {
        let dir = arg_value("--dir").unwrap_or_else(default_dir);
        let purge = arg_has("--purge");
        let _ = run_reg(&reg_uninstall_content());
        let _ = run_ps(&uninstall_script(&dir, purge));
        std::thread::sleep(std::time::Duration::from_millis(300));
        if std::fs::remove_dir_all(&dir).is_err() {
            // 有文件被占用时交给系统稍后删
            let _ = Command::new("cmd")
                .args(["/C", "ping", "-n", "3", "127.0.0.1", ">", "nul", "&", "rd", "/s", "/q"])
                .arg(&dir)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        if let Ok(me) = std::env::current_exe() {
            let _ = Command::new("cmd")
                .args(["/C", "ping", "-n", "2", "127.0.0.1", ">", "nul", "&", "del", "/F", "/Q"])
                .arg(&me)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        std::process::exit(0);
    }

    // 写 Program Files 与 HKLM 需要管理员权限
    if !is_admin() {
        if let Ok(cur) = std::env::current_exe() {
            let op = wide("runas");
            let file = wide(&cur.to_string_lossy());
            let params: Option<Vec<u16>> = if uninstall_mode() {
                Some(wide("--uninstall"))
            } else {
                None
            };
            let p_ptr = params
                .as_ref()
                .map(|p| p.as_ptr())
                .unwrap_or(std::ptr::null());
            unsafe {
                ShellExecuteW(
                    std::ptr::null_mut(),
                    op.as_ptr(),
                    file.as_ptr(),
                    p_ptr,
                    std::ptr::null(),
                    1,
                );
            }
            std::process::exit(0);
        }
    }

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            preflight,
            install_status,
            pick_dir,
            do_install,
            do_uninstall,
            spawn_uninstall_worker_cmd,
            launch_app,
            open_dir,
            quit,
            win_min
        ])
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running setup");
}
