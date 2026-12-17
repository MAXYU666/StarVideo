# 星星视频 StarVideo

[English](#english) · 中文

玻璃质感的本地音视频播放器，Rust + Tauri 2 构建，前端原生 HTML/CSS/JS。

## 功能概览

- 环境取色、每项独立进度 + 卡片进度条、进度条悬停帧预览
- Up Next 队列、片尾自动下一集、全屏 Now Playing、画中画 / 迷你播放器
- 海报墙媒体库、收藏与智能排序、深色 / 浅色 / 跟随系统主题
- 全键盘焦点导航、共享元素转场、音频淡入淡出、10 段均衡器
- 支持 mp4 / mkv / webm / mov / avi / flv / wmv / ts / mpeg / rmvb 等常见格式

## 目录结构

```
src/            前端页面（HTML / CSS / JS）
src-tauri/      Tauri 主应用（Rust 源码、配置、图标）
setup/          安装包构建器（Rust 源码 + 安装器前端）
tools/          开发与测试辅助脚本
dist/           安装包产物（不入库，通过 Release 分发）
```

## 本地构建

需要 Rust 工具链、Node.js 与 Tauri CLI。

```bash
# 安装前端依赖（如需要）后构建
npm install
npm run tauri build
```

> `src-tauri/bin/ffmpeg.exe`、`setup/payload/` 与编译产物 `target/` 不纳入仓库。

## 下载安装

前往 [Releases](../../releases) 页面下载对应 Windows 安装包。

## 许可证

本项目基于 [MIT 许可证](LICENSE) 开源。

---

<a id="english"></a>

# StarVideo

English · [中文](#星星视频-starvideo)

A glass-style local audio/video player built with Rust + Tauri 2, with a vanilla HTML/CSS/JS frontend.

## Features

- Ambient color extraction, per-item progress with card progress bars, hover frame preview on the seek bar
- Up Next queue, auto-play next episode at the end card, full-screen Now Playing, picture-in-picture / mini player
- Poster-wall media library, favorites and smart sorting, dark / light / system theme
- Full keyboard focus navigation, shared-element transitions, audio fade in/out, 10-band equalizer
- Common formats: mp4 / mkv / webm / mov / avi / flv / wmv / ts / mpeg / rmvb and more

## Directory

```
src/            Frontend pages (HTML / CSS / JS)
src-tauri/      Main Tauri app (Rust source, config, icons)
setup/          Installer builder (Rust source + installer frontend)
tools/          Development and test helper scripts
dist/           Build artifacts (not tracked; distributed via Releases)
```

## Build Locally

Requires the Rust toolchain, Node.js, and the Tauri CLI.

```bash
# Install frontend deps (if needed) and build
npm install
npm run tauri build
```

> `src-tauri/bin/ffmpeg.exe`, `setup/payload/`, and the `target/` build output are not tracked in the repository.

## Download

Grab the Windows installer from the [Releases](../../releases) page.

## License

Released under the [MIT License](LICENSE).
