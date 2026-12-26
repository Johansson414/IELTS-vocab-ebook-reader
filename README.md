# IELTS Vocab E-Book Reader（跨平台雅思词汇电子书阅读器）

一款轻量、离线优先、支持 **macOS** 与 **Windows** 原生桌面窗口的交互式词汇电子书阅读器。

> **开源合规说明（BYO-Content）**：本仓库**仅包含原创软件代码、跨平台桌面壳与一份 10 词原创演示词库**，**不包含**任何受版权保护的纸质/PDF 教材文本、例句或第三方商业音频。你可以在本地导入自己拥有合法使用权的词表与音频包。

---

## 核心特性

- **仿真双栏电子书排版**：还原纸质词汇书双栏阅读体验，支持 **纸质 / 护眼 / 夜间** 三套主题与 `A- / A / A+` 字号调节。
- **常驻关联词区（无需点击展开）**：每个词条的例句、搭配、助记下方常驻展示 **词性转换 / 易混淆 / 近义词**（仅显示词库内存在的关联词）。
- **一键发音 + 跨页跳转 + 返回历史**：点击主词或关联词即可播放英音；点击 `Pxxx ↗` 直达对应页并高亮，顶部出现 `← 返回 Pxxx`（快捷键 `Alt+←`）。
- **零解压 ZIP 音频流式播放**：内置 HTTP Range（`206 Partial Content`）服务，直接把 `uk/<slug>.mp3` 的 `.zip` 音频包放进软件目录即可点读，**无需解压**。
- **错词标星视图**：内置 `scripts/update_stars.py`，可将复习错词自动打上金色 **★** 星号并集中汇总。
- **双平台原生桌面体验**：
  - **macOS**：原生 Cocoa + `WKWebView` 独立应用（`IELTSVocabReader.app`），无终端黑框，关窗自动退出后台服务。
  - **Windows**：原生 C# `.NET Framework` 轻量外壳 + 独立无边框桌面窗口（`IELTSVocabReader.exe`），零 Python/Node 依赖，无需管理员权限。

---

## 快速开始

### 方式一：直接下载预编译安装包（推荐）
前往本仓库 **Releases** 页面下载：
- **macOS**：`IELTSVocabReader-macOS.zip` → 解压后把 `IELTSVocabReader.app` 拖入「应用程序」或双击运行（首次若提示未签名开发者，右键 →「打开」）。
- **Windows**：`IELTSVocabReader-Windows.zip` → 解压后双击 `IELTSVocabReader.exe` 即可打开独立桌面窗口。

*(推送 `v*` 标签后，GitHub Actions 会自动并行构建 Windows 与 macOS 安装包并发布到 Releases！)*

### 方式二：从源码本地运行 / 构建

#### macOS 构建原生 `.app`
```bash
chmod +x desktop/macos/build_macos.sh
./desktop/macos/build_macos.sh
# 产物位于：dist/macos/IELTSVocabReader.app
```

#### Windows 构建原生 `.exe`
双击运行：
```bat
desktop\windows\build_windows.bat
```
产物位于 `dist\windows\IELTSVocabReader.exe`（与 `dist\windows\app\` 保持同级）。

#### 直接运行本地服务（任意系统）
```bash
python3 scripts/server.py --port 8765
# 浏览器打开 http://127.0.0.1:8765/
```

---

## 导入你自己的词库与音频

### 1. 导入自定义 CSV 词库
准备 UTF-8 编码 CSV（表头：`chapter,chapter_title,word,ipa,pos_cn,example_en,example_cn,collocations,memory_notes,word_family,confusables,synonyms`），然后运行：
```bash
python3 scripts/import_csv.py my_vocab.csv --title "我的词汇书"
```
生成的 `app/data/book_data.js` 会自动覆盖演示词库，且已被 `.gitignore` 忽略，不会被误提交到 GitHub。

### 2. 挂载英音音频压缩包（无需解压）
将包含 `uk/<slug>.mp3` 的 `.zip` 文件放到以下任意位置，重启软件即可自动识别：
- **macOS**：与 `IELTSVocabReader.app` 同级目录，或源码的 `app/audio/` 目录
- **Windows**：`app\audio\` 目录，或与 `IELTSVocabReader.exe` 同级目录

如需自建免费英音包，可使用可选脚本（需自行安装 `edge-tts`）：
```bash
pip install edge-tts
python3 scripts/generate_audio_edge.py --zip app/audio/my-uk-audio.zip
```

### 3. 给复习错词打星号
```bash
python3 scripts/update_stars.py atmosphere regulate
# 或从文本文件批量导入：
python3 scripts/update_stars.py --file wrong_words.txt
```

---

## 版权声明（Copyright Notice）

- 本项目源代码基于 **MIT License** 开源。
- 仓库内的 `app/data/demo_book_data.js` 仅包含 **10 个原创示例词条**，全部释义与例句均为独立编写，用于演示界面排版与交互能力。
- **严禁**将任何受著作权保护的商业教材、扫描版 PDF、OCR 文本或未经授权的音频包提交至本公开仓库或 Pull Request。

---

## English Summary

**IELTS Vocab E-Book Reader** is a lightweight, offline-first vocabulary e-book reader with native desktop shells for both **macOS** (`Cocoa` + `WKWebView`) and **Windows** (`.NET` + standalone Chromium app window). It streams UK pronunciation MP3s directly from `.zip` archives with HTTP `206` range support (no unzipping required), renders a classic two-column book layout with always-visible word families / confusables / synonyms, and ships strictly with an original 10-word demo dataset (BYO-content architecture for copyright compliance).
