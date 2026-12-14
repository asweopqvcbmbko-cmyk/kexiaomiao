# Muse 自动化知识更新指南（无后端单仓版）

「河科汇」已重构为纯本地离线优先 Android APK，**已永久下线原 `/api/forum` 接口与自建后端**。  
Muse 请勿再调用 `/api/*`，请统一通过本指南自动更新 **「AI 知识」** 与 **「学习资料」**。

---

## 一、Muse 更新知识的唯一数据源

- 目录文件：`data/catalog.json`
- 推送 `data/catalog.json` 到 GitHub 后，`.github/workflows/sync-r2.yml` 会自动校验并同步至 `https://files.luoyangcampus.cn/catalog.json`。
- 用户端 App 打开时自动通过 `ETag` 拉取增量并触发本地通知推送，**无需重新打包 APK**。

---

## 二、Muse 一键发布命令（推荐）

### 1. 发布「AI 知识」
```powershell
node scripts/muse-publish.mjs ai `
  --title "文章标题" `
  --category "科研效率" `
  --summary "一句话摘要" `
  --points "要点一|要点二|要点三" `
  --content "正文内容（段落间用 \n\n）" `
  --source "Muse AI" `
  --url "https://github.com/yanm50408-ctrl/haust-campus-hub" `
  --push
```
- `--category` 允许值：`模型动态`、`科研效率`、`编程工具`、`校园实践`。

### 2. 发布「学习资料」
```powershell
node scripts/muse-publish.mjs resource `
  --title "资料标题" `
  --discipline "计算机与软件" `
  --course "数据结构" `
  --material-type "期末复习" `
  --file "D:\path\to\file.pdf" `
  --summary "资料简介" `
  --push
```
- `--discipline` 允许值：`高等数学与理化`、`计算机与软件`、`机械与车辆`、`电子与电气`、`外语与四六级`、`思政与人文通识`、`经管与法学`、`医学与农林`、`考研与学科竞赛`。
- 若已配置 `R2_ENDPOINT`、`R2_BUCKET`、`AWS_ACCESS_KEY_ID`、`AWS_SECRET_ACCESS_KEY`，脚本会自动将 PDF/DOCX 上传至 `uploads/`。

### 3. 批量 JSON 导入
```powershell
node scripts/muse-publish.mjs json ./muse-batch.json --push
```
`muse-batch.json` 可包含 `aiNews` 和/或 `resources` 数组，脚本会自动去重合并并运行 `scripts/validate-catalog.mjs` 校验后自动推送。
