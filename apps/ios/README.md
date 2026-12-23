# 科小喵 iOS 原生版

使用 SwiftUI 构建，支持 iOS 17 或更新版本的 iPhone。当前版本与上游正式版 0.4.1 对齐，构建号为 47。

## 安装

从 [v0.4.1 发布页](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/tag/v0.4.1) 下载 iOS 自签 IPA，按[自签安装说明](docs/INSTALL.txt)使用自己的 Apple 账号安装。保留扩展可使用 WidgetKit 小组件和 ActivityKit 实况功能。 更新入口在「我的 → 软件更新」。自签版会检查原仓库的 IPA 附件，同版本换包也能提醒。

## 构建

用 Xcode 打开 `CampusCharge.xcodeproj`，选择 `CampusCharge` 方案。真机开发时为主 App 和小组件扩展使用同一开发团队和 App Group。工程描述文件为 `project.yml`，可用 XcodeGen 重新生成工程。

Release 归档后用 `Scripts/package-selfsign.sh <xcarchive> <输出目录>` 生成自签 IPA。发布时将生成的 IPA 和 `ios-release.json` 一起上传到同一个 GitHub Release。每次发版和同版本换包都重新生成并上传两项，IPA 保留原始文件名，GitHub 标签留空。更新检查用 IPA 的摘要匹配 JSON 里的构建标识。发布后使用旧版检查「下载新版 IPA」，使用新版检查「已是最新」。同版本换包时也用上一个 IPA 验证提醒。

应用入口在 `App/`，小组件及实况扩展在 `Widget/`，业务逻辑和 SwiftUI 界面在 `CampusKit/`。可用 `swift test --package-path CampusKit` 运行离线单测。若构建环境缺少 Metal 着色器编译工具，先在 Xcode 安装 Metal Toolchain。

## 数据与验证

教务、校园门户和学习通分别使用官方认证。保存的账号凭据只存于设备钥匙串。充电桩查询访问公开的校园充电服务，服务设备凭据单独保存。

[上游对照清单](docs/PARITY-CHECKLIST.md) · [验证记录](docs/VERIFICATION.md)
