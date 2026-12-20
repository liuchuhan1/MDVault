# MDVault

[![Release](https://img.shields.io/badge/release-v1.0.6-blue)](https://github.com/liuchuhan1/MDVault/releases/tag/v1.0.6)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](https://github.com/liuchuhan1/MDVault)

一款同时支持 **macOS / Windows / Linux** 的本地 Markdown 笔记软件。笔记存放在你指定的独立目录里，通过**私有 Git 仓库**在多台设备之间同步；写作时可在编辑模式与渲染页面之间自由切换。

## 下载

所有平台的安装包都在 [Releases v1.0.6](https://github.com/liuchuhan1/MDVault/releases/tag/v1.0.6) 附件中（无需登录，由 GitHub Actions 三平台自动构建）：

**Windows**

| 版本 | 下载 |
| --- | --- |
| 安装包 | [MDVault Setup 1.0.6.exe](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault.Setup.1.0.6.exe) |
| 便携版（免安装） | [MDVault 1.0.6.exe](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault.1.0.6.exe) |

**macOS**（Intel 芯片选 x64 版，M1/M2/M3 及更新芯片选 arm64 版；应用未做 Apple 公证，首次打开若被 Gatekeeper 拦截，请右键「打开」或在「系统设置 → 隐私与安全性」中放行）

| 版本 | 下载 |
| --- | --- |
| Apple Silicon（arm64） | [MDVault-1.0.6-arm64.dmg](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault-1.0.6-arm64.dmg) |
| Intel（x64） | [MDVault-1.0.6.dmg](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault-1.0.6.dmg) |
| Apple Silicon zip | [MDVault-1.0.6-arm64-mac.zip](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault-1.0.6-arm64-mac.zip) |
| Intel zip | [MDVault-1.0.6-mac.zip](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault-1.0.6-mac.zip) |

**Linux**

| 版本 | 下载 |
| --- | --- |
| AppImage（x64） | [MDVault-1.0.6.AppImage](https://github.com/liuchuhan1/MDVault/releases/download/v1.0.6/MDVault-1.0.6.AppImage) |

> AppImage 首次运行：`chmod +x MDVault-1.0.6.AppImage && ./MDVault-1.0.6.AppImage`（或安装后通过桌面入口启动）。

## 功能

- **独立目录存储**：所有笔记集中在一个可自定义的目录中，纯 `.md` 文件，不锁定数据。
- **新建与导入**：创建空白笔记，或从本机导入已有的 `.md` / `.markdown` / `.txt` 文件（支持多选）。
- **一键建仓**：授权后只需填写分组名，点一下按钮即全自动完成「API 创建私有仓库 → 写入标记 → 首次提交 → 推送」，全程无需打开网页手动建仓。
- **Git 同步与冲突处理**（参考 GitHub 代码协作逻辑的三层策略）：
  1. 同步前先把本地改动**提交为快照**——任何操作都留了底，永不丢数据；
  2. 与云端比对：仅云端有更新→自动下载；仅本地有更新→直接上传；两边都改了但**不重叠**（不同文件或同文件不同段落）→三方合并自动融合，全程无感；
  3. 只有**同一文件同一处**被两边都修改（真冲突）时，弹出逐文件选择框：**保留本地** / **下载云端覆盖**（旧版进历史可找回）/ **两者都保留**（本地版自动另存「冲突副本」，云端版本生效）。
- **编辑器工具栏**：标题 H1–H3、粗体、斜体、删除线、行内代码、代码块、引用、无序/有序/任务列表、表格、链接、图片、分割线、行内公式与公式块、常用表情、撤销/重做，一键插入 Markdown 语法。
- **多仓库分组**：每个笔记分组对应一个专用私有仓库，可在软件内创建、命名、重命名、切换与移除。
- **OAuth / API Key 授权**：OAuth 登录调用**系统默认浏览器**（设备码流程）完成授权——浏览器里已登录的账号可直接使用，不用在内置窗口重复登录，**无需注册任何 OAuth 应用**（内置 GitHub CLI / GitLab CLI 官方公开 Client ID，开箱即用）；平台不支持自动创建时（Gitee），弹窗引导配置 API Key 作为替代（PAT 同样无需注册应用）。
- **授权后自动扫描**：登录后自动扫描账号全部私有仓库并列出已有的 MDVault 专属仓库，勾选即可直接同步为分组；新建仓库分组仅作为可选按钮，账号下没有任何专属仓库时才必须新建（名称留空默认「工作笔记」）。
- **统一仓库标记**：仓库内写入 `.mdvault.json` 标记文件，软件据此识别专用仓库，拒绝接管普通仓库或重复标记。
- **分组分享**：搜索平台用户并添加为协作者，支持只读 / 可编辑权限。
- **三种视图**：编辑 / 分屏 / 预览，输入后自动保存（700ms 防抖）。
- **代码块语法高亮**：预览中的代码块按语言着色，支持 JavaScript / TypeScript / Python / Java / C / C++ / C# / Go / Rust / SQL / Shell / YAML / JSON / HTML / CSS / Ruby / Swift / Lua / Perl / Diff / Dockerfile 等常见语言，GitHub 风格配色随明暗主题自动切换；编辑器内的围栏代码块（```python 等）同步支持高亮，并保留一键复制按钮。
- **增强渲染**：**Mermaid 流程图**、表格、KaTeX 数学公式、Emoji、任务列表等。
- **关闭行为可选**：点击关闭按钮时询问「最小化到任务栏」还是「直接退出」，可勾选「记住我的选择，下次不再提示」；最小化后保留系统托盘图标（点击恢复窗口，右键菜单可打开/退出），后台同步不受影响；也可在设置中固定关闭行为，随时改回。
- **本地安全**：令牌使用系统密钥链加密存储、克隆地址凭据不会发送给界面；Electron 上下文隔离，笔记正文不执行 HTML。

## 技术栈

Electron 42 · React 19 · TypeScript · Vite 8 · CodeMirror 6 · markdown-it · highlight.js · Mermaid 13 · KaTeX · simple-git

## 快速开始

需要 Node.js 22.12+ 与 Git。

```bash
npm install
npm run dev          # 启动应用（开发模式，自动打开 DevTools）
```

## 打包为桌面应用

```bash
npm run build        # 类型检查 + 构建前端与主进程

npm run pack:win     # Windows：生成安装包与便携版到 release/
npm run pack:mac     # macOS：生成 .dmg / .zip 到 release/
npm run pack:linux   # Linux：生成 AppImage 到 release/
```

> **跨平台说明**：macOS 安装包必须在 macOS 机器上执行 `pack:mac`（这是 Apple 签名与打包机制的限制）；Windows 安装包在 Windows 上执行 `pack:win`。源码本身完全跨平台。

## 使用说明

### 1. 设置存储目录

首次启动默认使用 `文档/MDVault`。点击左下角目录或进入「设置」可更换为任意独立目录。切换目录后会自动重新加载笔记列表。

### 2. 新建 / 导入 / 重命名 / 删除

- 左侧「新建笔记」创建空白文件；「导入」可一次选择多个文件。
- 双击文件名或点击铅笔图标重命名；点击垃圾桶图标删除（有二次确认）。
- 顶部标题也可点击直接重命名当前笔记。

### 3. 连接私有 Git 仓库

1. 在 GitHub / GitLab / Gitee 等平台创建一个**私有**空仓库（或已有仓库）。
2. 打开「设置 → 私有 Git 仓库同步」，填写仓库地址与分支（默认 `main`）。
3. 点击「连接 / 重新连接仓库」。
   - 若本地目录为空：直接 `git clone` 远端内容。
   - 若本地已有笔记：初始化仓库、提交本地内容，再尝试合并远端（存在冲突时保留本地内容，可稍后手动处理）。
4. 填写提交作者名称与邮箱（仅写入本仓库的本地 Git 配置）。
5. 点击左侧或顶部的「同步」按钮，即可提交本地改动、拉取远端并推送。

**认证方式**

- **HTTPS**：推荐使用个人访问令牌（PAT）。首次推送时系统可能弹出 Git 凭据窗口；也可先在本机执行 `git config --global credential.helper manager` 配置凭据存储。
- **SSH**：填入 `git@github.com:用户名/仓库.git`，需先在本机生成 SSH 密钥并添加到平台账号。

> 同步采用 `pull --rebase`。若两台设备同时修改同一文件产生冲突，同步会中止并提示；请在存储目录中用 Git 命令解决冲突后再次同步。

### 4. 笔记分组与专用仓库（Git 集成）

左侧「笔记分组」区域可创建多个分组，每个分组对应一个**独立的私有仓库**和独立的本地目录。点击分组即可切换，笔记列表与同步状态随之切换。

**新建分组**

1. 点击分组区的「＋」打开连接向导。
2. 选择平台：GitHub / GitLab / Gitee。
3. 选择授权方式：
   - **OAuth 弹窗授权**：在弹窗中输入设备码完成登录授权，软件随即自动创建私有仓库。GitHub、GitLab 支持此方式，且**无需注册应用**——软件内置官方 CLI 的公开 Client ID（GitHub 用 GitHub CLI `gh` 的公开 ID，GitLab 用 GitLab CLI `glab` 对 gitlab.com 的官方内置 ID），打开授权弹窗输入验证码即可。若想改用自己注册的 OAuth 应用，展开「高级选项」填入自注册的 Client ID（软件会记住，下次自动带出）。
   - **复用本机 GitHub CLI（可选加速）**：若本机安装并登录过 GitHub CLI（`gh auth login`），GitHub 平台的授权页会出现「复用本机 GitHub CLI 登录态」按钮，一键取凭据免弹窗。
   - **API Key（个人访问令牌）**：当平台不支持 OAuth 自动创建（如 Gitee）时自动引导此路径。弹窗会列出所需权限并附上预选好权限的令牌创建页面，点击「打开令牌创建页面」→ 在平台点击创建并复制令牌 → 粘贴回软件即可。PAT 同样不需要注册任何应用。
4. 填写分组名称、仓库名称（可选，留空自动生成）、描述（可选），点击创建。

创建流程：校验命名 → 授权 → 创建私有仓库 → 初始化本地仓库并写入统一标记 → 提交推送 → 保存分组。任何一步失败都不会留下半成品分组。

**统一仓库标记**

每个专用仓库都包含 `.mdvault.json` 标记文件（含软件标识 `MDVault`、版本号、分组 ID、仓库标识等），仓库描述带 `[MDVault]` 前缀。软件据此识别专用仓库：

- 导入时校验标记，普通仓库、外来软件标记、残缺标记、版本不兼容的仓库都会被拒绝接管。
- 分组名重复、仓库已被其它分组绑定、标记重复登记等情况会被拦截并提示。
- 重命名分组/仓库时，本地标记、远端仓库内的 `.mdvault.json`（自动提交并推送）与仓库描述三处同步更新。

**分享分组**

点击分组行上的分享图标，搜索平台用户并选择「只读」或「可编辑」权限，即可将其添加为仓库协作者。弹窗内同时列出已有协作者。权限不足、用户不存在、已存在协作者等情况会给出明确提示。

**导入已有专用仓库**

向导中选择「导入已有专用仓库」，填写 `owner/repo`，软件会克隆并校验标记，通过后才作为分组导入。

> 令牌经系统密钥链加密保存在本地；克隆地址中的凭据仅在同步时使用，不会出现在界面上。移除分组仅从软件中解绑，本地笔记文件会保留。

### 5. 编辑与预览

顶部切换 **编辑 / 分屏 / 预览**：

- **编辑**：CodeMirror 编辑器，支持 Markdown 语法高亮、围栏代码块按语言高亮与自动换行。
- **分屏**：左侧编辑、右侧实时渲染。
- **预览**：专注阅读渲染后的页面。

预览支持：标题、列表、引用、链接、图片、表格、行内/围栏代码块（语法高亮 + 复制按钮）、`mermaid` / `flowchart` 代码块渲染为流程图、`$行内公式$` 与 `$$块级公式$$`、以及 `:smile:` 等 Emoji 写法。

示例：

````markdown
```mermaid
flowchart LR
  A[本地笔记] --> B[Git 提交]
  B --> C[私有仓库]
  C --> D[其他设备]
```

| 功能 | 状态 |
| --- | --- |
| 表格 | 支持 |
| 公式 | 支持 |

质能方程：$E = mc^2$

:rocket: 开始记录
```

### 6. 关闭行为与系统托盘

- 默认点击窗口关闭按钮会弹出询问：**最小化到任务栏**（推荐，后台同步不中断）或**直接退出**，可勾选「记住我的选择，下次不再提示」。
- 最小化后窗口隐藏，系统托盘保留 MDVault 图标：单击图标恢复窗口，右键菜单提供「打开 MDVault」与「退出」。
- 设置中的「点击关闭按钮时」可随时在**每次询问 / 最小化到任务栏 / 直接退出**之间切换。`

## 目录结构

```
electron/            主进程：文件读写、设置、Git 同步
  main.ts            Electron 入口与 IPC 注册
  preload.ts         安全暴露 API 给渲染进程
  fileManager.ts     独立目录、笔记增删改查、分组工作目录切换
  gitManager.ts      clone / status / commit / pull / push
  integration/       Git 仓库集成
    core.ts          标记、命名校验、错误分类（纯逻辑，可单测）
    providers.ts     平台能力表（GitHub/GitLab/Gitee）
    http.ts          平台 API：创建/重命名仓库、搜索与邀请协作者
    oauth.ts         OAuth 设备码弹窗授权
    credentials.ts   令牌加密存储
    manager.ts       分组创建/导入/切换/重命名/分享编排
    index.ts         集成 IPC 注册
src/                 渲染进程
  App.tsx            主界面与状态管理
  components/        侧边栏、分组面板、连接向导、分享弹窗、编辑器、预览、设置
  utils/markdown.ts  markdown-it + Mermaid + KaTeX 渲染管线
  styles.css         浅色 / 深色主题样式
types/               主进程与渲染进程共享类型
tests/core.test.mjs  核心逻辑单元测试
build/icon.png       应用图标
```

## 常见问题

- **同步时报「不是 Git 仓库」**：请先在设置中连接仓库，或确认存储目录未被手动删除 `.git`。
- **推送需要认证**：HTTPS 仓库需要 PAT，SSH 仓库需要已授权的密钥；也可在终端先手动执行一次 `git push` 完成认证。
- **预览中公式未渲染**：确认使用 `$...$` / `$$...$$` 语法，且没有与代码块标记冲突。
- **流程图未渲染**：代码块语言需写 `mermaid` 或 `flowchart`。
- **还需要注册 OAuth 应用吗**：不需要。GitHub、GitLab 已内置官方 CLI（`gh` / `glab`）的公开 Client ID，设备码授权开箱即用；且都经过端点实测验证。若内置 ID 因平台策略变更失效，可在向导「高级选项」里填入自己注册的 Client ID 顶替；也可直接改用 API Key（PAT）路径，同样支持自动创建仓库。
- **创建仓库报「权限不足」**：令牌需具备创建私有仓库的权限（GitHub `repo`、GitLab `api`、Gitee `projects`）；重新生成令牌并勾选完整权限后再试。
- **导入仓库被拒绝**：仅带 MDVault 标记（`.mdvault.json`）的专用仓库可导入，普通仓库出于安全考虑会被拒绝。
- **数据在哪**：全部在「存储目录」中，为普通 Markdown 文件；分组各自位于 `groups/<分组ID>/` 子目录。设置与加密令牌位于系统用户数据目录下。
- **运行单元测试**：`node --experimental-strip-types --test tests/core.test.mjs`。
