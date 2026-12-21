# 科小喵（KeXiaoMiao）· 科大校园助手

[![CI](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/actions/workflows/ci.yml/badge.svg)](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/asweopqvcbmbko-cmyk/kexiaomiao?label=Release&color=5548d9)](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

一款面向河南科技大学同学的轻量级开源校园日常助手，采用 **React + TypeScript + Capacitor Android**（兼顾 Electron 桌面端复用）架构。所有教务、学习通、校园卡与电费请求**全部由用户设备纯本地直连官方服务器**，无任何第三方认证中转或云端存密后台；详见 [《数据流向与隐私安全自查说明》](./docs/SECURITY_AND_PRIVACY_AUDIT.md)。

iPhone 用户可使用 [iOS 原生版（SwiftUI）](./apps/ios)，安装包与更新记录见 [Releases 发布页](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases)。

## 应用预览

界面均为演示数据，点击海报可查看原图。

<table>
  <tr>
    <td><a href="./docs/gallery/01-3d-map.png"><img src="./docs/gallery/01-3d-map.png" alt="双校区离线 3D 校园地图" width="420"></a></td>
    <td><a href="./docs/gallery/02-schedule-exam.png"><img src="./docs/gallery/02-schedule-exam.png" alt="课程表、考试倒计时与空闲教室" width="420"></a></td>
  </tr>
  <tr>
    <td><a href="./docs/gallery/03-chaoxing.png"><img src="./docs/gallery/03-chaoxing.png" alt="超星学习通仪表盘" width="420"></a></td>
    <td><a href="./docs/gallery/04-notices.png"><img src="./docs/gallery/04-notices.png" alt="教务处与 30 学院校园通知离线库" width="420"></a></td>
  </tr>
  <tr>
    <td><a href="./docs/gallery/05-chargers-island.png"><img src="./docs/gallery/05-chargers-island.png" alt="四平台聚合充电桩与灵动岛" width="420"></a></td>
    <td><a href="./docs/gallery/06-resources-mentors.png"><img src="./docs/gallery/06-resources-mentors.png" alt="河科汇学习资料库与导师查询" width="420"></a></td>
  </tr>
  <tr>
    <td><a href="./docs/gallery/07-widgets-power.png"><img src="./docs/gallery/07-widgets-power.png" alt="原生矢量桌面小组件与双表电量" width="420"></a></td>
    <td><a href="./docs/gallery/08-privacy-theme.png"><img src="./docs/gallery/08-privacy-theme.png" alt="纯端侧直连、开源隐私与明暗外观" width="420"></a></td>
  </tr>
</table>

## 核心功能

- **双校区离线 3D 校园地图**：内置开元与西苑校区精细 3D 建筑建模（含昼夜双色光照、建筑屋顶点击定位、校园设施与取件快码/快递/澡堂/空教室/充电桩生活雷达），按需懒加载不拖慢冷启动。
- **今日课表、考试倒计时与空教室查询**：支持 1–20 周快速选周、日/周视图切换、冲突排查、考试倒计时提醒，以及按教学楼与节次筛选连空自习教室。
- **超星学习通仪表盘**：原生聚合未交作业、双源考试安排、课程任务与学习进度，支持紧急度分组、直观倒计时徽章、忽略指定课程与一键跳转学习通 App。
- **全校与 30 学院校园通知离线库**：覆盖教务处、全校通知与 30 个学院/书院多选订阅，原生并发拉取、校内直连 / WebVPN 自动回退，IndexedDB 离线缓存正文秒读。
- **四平台聚合充电桩 & 实况灵动岛**：支持开元 / 西苑 / 全校分校区筛选、楼栋单插口实时状态与已充时长、实时步行测距、常用站点跨校区收藏、空口后台提醒，并在 Android 16 适配超级岛 / 流体云实时进度胶囊。
- **河科汇学习资料库 & 导师查询**：原生集成 9 大学科 300+ 份课程讲义（内置 PDF / DOCX 在线预览、AI 专区与 GPA 绩点计算器）；首页上滑菜单直达「导师查询」，收录 21 个学院 1181 位博导/硕导公开信息，离线秒搜、收藏置顶与官网精读模式直达。
- **三款原生矢量桌面小组件 & 双表电费**：提供「今日课表 4×2」「整周课表 4×4」「校园状态 2×2」三款超清矢量磨砂玻璃小组件，并清晰区分宿舍「空调电 | 照明电」双表电量与校园卡余额。
- **无感续登、脱敏诊断与在线更新**：Android Keystore 本机加密保存可选凭据，支持应用内多路加速检查更新、SHA-256 校验覆盖安装与一键复制脱敏诊断报告。

## 技术栈

- **前端 UI**：React 19、TypeScript、Vite、MapLibre GL + Three.js（离线 3D 校园渲染）、原生 CSS 语义变量（浅色 / 深色 / 跟随系统）
- **移动端**：Capacitor 8 + 原生 Android Java 插件（`SchoolBrowserPlugin`、`SchoolCredentialsPlugin`、`CampusLiveIslandPlugin`、`CampusWidgetPlugin`、`NativePushPlugin`、`AppUpdaterPlugin`）
- **iOS 端**：独立 SwiftUI + WidgetKit / ActivityKit 原生工程（位于 `apps/ios/`）
- **桌面端**：Electron（复用同一套 Web 界面与数据门面）
- **本地存储**：Android Keystore（`AES/GCM/NoPadding` 本机加密凭据）、IndexedDB（校园通知与正文离线库）、`localStorage`（首帧快照与偏好设置）

## 目录结构

```text
.
├── apps/
│   ├── web/                # React + TypeScript 主界面与离线单元测试
│   ├── desktop/            # Electron 桌面端适配
│   └── ios/                # SwiftUI 原生 iOS 工程
├── mobile/
│   └── android/            # Capacitor Android 工程、原生插件与桌面小组件
├── scripts/
│   ├── init-release-keystore.ps1  # 一次性生成本地固定 Release 签名密钥
│   └── release-apk.ps1            # 一键构建固定签名 APK 并推送至 GitHub Releases
└── docs/
    ├── gallery/            # 应用宣传海报
    └── SECURITY_AND_PRIVACY_AUDIT.md  # 数据流向与隐私安全自查说明
```

## 本地开发与构建

### 1. 安装依赖与运行 Web 预览

```bash
pnpm install
pnpm dev:web
```

浏览器打开 `http://localhost:5173/?preview=1` 可在离线状态下预览全部界面与交互动效。

### 2. 类型检查与离线单元测试

```bash
pnpm typecheck
pnpm test
```

### 3. 构建 Android APK

```bash
pnpm build:web
cd mobile && npx cap sync android
cd android && ./gradlew assembleDebug
```

### 4. 一键签名发版（云端自动更新）

首次发版前在本机生成固定签名密钥（已加入 `.gitignore`，不会入库）：

```powershell
.\scripts\init-release-keystore.ps1
```

发版推送至 GitHub Releases 并自动更新 `update-manifest.json`：

```powershell
# 发布正式版
.\scripts\release-apk.ps1 -Channel stable -VersionName 0.4.0 -Notes "更新说明"
```

## 隐私与免责声明

- 本项目为开源第三方校园工具，与河南科技大学官方及超星学习通无官方隶属关系。
- 所有教务、学习通、校园卡与电费请求均由用户设备**直接发往官方域名**，不经过任何第三方中转服务器，不收集、不上传任何个人账号、密码、Cookie 或成绩数据。
- 完整外联域名清单、系统权限说明与抓包复核指引请参阅 [《科小喵数据流向与隐私安全自查说明》](./docs/SECURITY_AND_PRIVACY_AUDIT.md)。

## License

[MIT](./LICENSE)
