# 河科汇 UGC 隔离区上传 Worker（P1）

本 Worker 为「河科汇」无后端资料投稿提供极简、零运维的隔离区上传与审核队列能力，与 App 内 `HekehuiUgcModal` 无缝对接。

## 安全红线
- **严禁写入正式目录 `uploads/`**：文件本体一律落盘 `pending/files/YYYY-MM-DD/<id>.<ext>`，审核单元数据落盘 `pending/submissions/YYYY-MM-DD/<submissionId>.json`。
- **三重校验**：扩展名白名单（`pdf / docx / pptx / zip`）+ 文件头魔数校验 + 单文件上限 25MB + IP 滑窗频控（10 次/小时）。
- **隐私零接触**：仅处理公开资料投稿元数据，不接触任何教务/学习通账号、Cookie 或个人课表。

## 部署步骤
1. 复制 `wrangler.toml.example` 为 `wrangler.toml`，核对 `bucket_name`。
2. 配置签名密钥：
   ```bash
   wrangler secret put UGC_SIGNING_SECRET
   ```
3. 部署 Worker：
   ```bash
   wrangler deploy
   ```
4. 在客户端构建环境变量中配置：
   ```bash
   VITE_HEKEHUI_UGC_WORKER_URL=https://hekehui-ugc-worker.<your-subdomain>.workers.dev
   ```
   未配置时客户端自动回退为 P0 审核流（GitHub Issue 预填 + 一键复制审核单）。

## 管理员审核入库流程
1. 从 R2 `pending/submissions/` 下载待审 JSON，并核验对应的 `pending/files/` 文件或网盘链接无版权/违规问题。
2. 一键审核入库并同步正式 `uploads/` 与 `data/catalog.json`：
   ```bash
   node scripts/muse-publish.mjs approve ./sub-20261221-xxxxxx.json --file ./reviewed-file.pdf --push
   ```
3. `sync-r2.yml` 将自动校验并推送最新的 `catalog.json` 至 `https://files.luoyangcampus.cn/catalog.json`。
