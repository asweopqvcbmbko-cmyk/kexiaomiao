# 科小喵 · 河南科技大学校园助手（原生 Android）

> 纯原生 Kotlin + Jetpack Compose 架构的河南科技大学校园助手。  
> 历史 React / TypeScript / Capacitor 版本已完整归档于 [`legacy-capacitor`](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/tree/legacy-capacitor) 分支，后续开发统一在 `main` 分支推进。

## 技术栈与模块结构

- **语言与框架**：Kotlin 2.1 + Jetpack Compose (Material 3) + Hilt + Room + DataStore + OkHttp + Coroutines
- **视觉与动效**：`io.github.kyant0:backdrop` 液态玻璃 + `:kxm-coui` 原生弹簧手势与圆角体系 + MapLibre / 3D 校园地图
- **多模块结构**：
  - `:app` — Android 主工程（Compose UI、网络认证、本地持久化、桌面小组件、推送与实况提醒）
  - `:core-scraper` — 纯 Kotlin JVM 解析与算法模块（课表、成绩、GPA、考试、通知、学习通、充电桩、电费、体测等，可离线单测）
  - `:kxm-coui`（`third_party/coui-kit`）— 界面圆角与弹性滚动组件库

## 界面风格

在「我的 → 外观主题 → 界面风格」可选择 **经典 UI** 或 **冬夜 UI（测试版）**，默认保留经典 UI。选择保存在本机，重启后继续使用；浅色/深色与液态玻璃/低功耗等选项独立设置。冬夜风格采用测试版的冬日校园首页、星蓝配色及学习通、河科汇、充电桩、个人中心的主题卡片；河科汇资料专区和所有业务入口继续使用正式版数据和逻辑。

## 本地开发与构建

### 环境要求
- Android Studio Ladybug / Meerkat 或更高版本
- JDK 17 或 JDK 21
- Android SDK（`compileSdk 36` / `minSdk 26`）

### 快速开始
```bash
git clone https://github.com/asweopqvcbmbko-cmyk/kexiaomiao.git
cd kexiaomiao
```

运行离线解析与单元测试：
```bash
./gradlew :core-scraper:test :app:testDebugUnitTest
```

构建 Debug 安装包：
```bash
./gradlew :app:assembleDebug
```

> **签名说明**：Debug 包可直接使用默认调试签名安装；Release 正式签名依赖本地 `keystore.properties`（已在 `.gitignore` 严格忽略，**切勿提交**）。

## 协作者提 PR 指南

1. Fork 本仓库或基于 `main` 创建功能分支（例如 `feat/xxx`、`fix/xxx`）。
2. 提交前请确保通过：
   - `./gradlew :core-scraper:test`
   - `./gradlew :app:testDebugUnitTest`
   - `./gradlew :app:assembleDebug`
3. 严禁提交任何个人账号密码、学号、Cookie、Token、API Key、`keystore.properties`、`local.properties` 或未脱敏抓包日志。
4. 涉及解析规则改动时，请附带脱敏后的离线单元测试样例；涉及 UI 改动请同时验证浅色/深色模式。

## 隐私与安全边界

- **本地直连**：教务、成绩、考试、体测、校园卡、电费、学习通均由本机直接访问学校/平台官方接口，零校园凭据上云。
- **硬件加密**：记住密码使用本机 `AndroidKeyStore`（AES-256-GCM）加密存储，且禁用系统云备份（`allowBackup=false`）。
- **服务隔离**：充电桩聚合服务（`charge.qianze.top`）仅使用独立匿名设备凭证；河科汇公开资料与投稿服务与校园会话完全隔离。正式版默认每天向 Umami 发送一次匿名启动事件和应用版本，可在隐私与安全声明中关闭。不发送页面浏览、搜索记录或诊断日志。
- **开源协议**：MIT License。本项目为河科大学生自发维护的非官方开源工具，与河南科技大学官方及超星官方无隶属关系。
