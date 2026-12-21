# 河科汇 UGC 全自动审核 + 免审口令 Worker（方案 1 + 方案 2）

零服务器成本，直接运行在 Cloudflare 免费额度上（Workers 10 万次/天 + Workers AI 10,000 Neurons/天 + 现有 R2 存储桶）。

## 核心机制
1. **双目录解耦（互不覆盖）**：
   - 官方人工维护的 `catalog.json` 仍走 `GitHub Actions → R2`；
   - 同学自动上架的资料由本 Worker 独立维护在 `https://files.luoyangcampus.cn/ugc-catalog.json`，App 端拉取时自动合并展示。
2. **方案 2 · 贡献者免审口令**：
   - 将 `UGC_TRUST_CODES` 中的口令发给信任的学长、学委或核心贡献者；
   - 在 App 投稿弹窗填入该口令并选择本地 PDF/DOCX/PPTX/ZIP，经魔数检验后 **直接上架 `uploads/ugc/` + `ugc-catalog.json`，30 秒全校可见**。
3. **方案 1 · Workers AI 自动初审**：
   - 陌生同学不填口令直接上传本地文件 → 先过扩展名/魔数/25MB/频控/黑名单词硬关卡 → 再由 Workers AI 审阅课程元信息与前 1200 字抽样文本：
     - **通过（`approve`，置信度 ≥ 0.72）**：自动移入 `uploads/ugc/` 并写入 `ugc-catalog.json`；
     - **存疑（`review` 或仅填网盘外链）**：保留在 `pending/submissions/` 隔离区待人工复核；
     - **违规（`reject`）**：当场拦截并销毁临时文件。
4. **举报自动熔断下架**：
   - App 内对 UGC 资料开放「举报异常」入口；同一份资料被 `≥ 2` 个不同设备举报（`REPORT_QUARANTINE_THRESHOLD` 可调），Worker 自动将其从 `ugc-catalog.json` 下架并移至 `quarantine/` 隔离区。

## 5 分钟上线步骤
```powershell
cd workers/hekehui-ugc-worker
Copy-Item wrangler.toml.example wrangler.toml
npx wrangler login
npx wrangler secret put UGC_SIGNING_SECRET
npx wrangler secret put UGC_ADMIN_KEY
npx wrangler secret put UGC_TRUST_CODES
npx wrangler deploy
```
部署完成后，把得到的 `https://hekehui-ugc-worker.<subdomain>.workers.dev` 写入前端环境变量：
```env
VITE_HEKEHUI_UGC_WORKER_URL=https://hekehui-ugc-worker.<subdomain>.workers.dev
```

## 管理员应急一键下架
```powershell
curl.exe -X POST "https://hekehui-ugc-worker.<subdomain>.workers.dev/api/ugc/admin/takedown" `
  -H "Authorization: Bearer 你的UGC_ADMIN_KEY" `
  -H "Content-Type: application/json" `
  -d "{\"resourceId\":\"ugc-20261221-xxxxxx\",\"reason\":\"人工下架\"}"
```
