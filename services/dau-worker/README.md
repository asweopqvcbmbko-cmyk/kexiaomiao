# 科小喵 · 零成本匿名日活（DAU）统计部署指南

本目录是一个零依赖 Cloudflare Worker + KV 极简统计服务，免费额度（每天 10 万次请求）完全够全校使用，且**绝不收集学号、姓名、Cookie、IP 或设备硬件号**。

## 3 分钟免费部署步骤

1. 前往 [https://dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) 免费注册 Cloudflare 账号（无需绑卡）。
2. 在本目录打开终端，登录并创建 KV 命名空间：
   ```powershell
   cd services/dau-worker
   npx wrangler login
   npx wrangler kv namespace create DAU_KV
   ```
3. 把上一步输出的 `id` 填进 `wrangler.toml` 的 `id = "..."` 中。
4. 设置你的看板查看密码并部署：
   ```powershell
   npx wrangler secret put STATS_KEY
   npx wrangler deploy
   ```
5. 部署成功后会得到一个地址（如 `https://kexiaomiao-dau.<你的子域>.workers.dev`），如有自己的域名也可以在 Cloudflare 后台绑定自定义子域名（如 `https://stats.yourdomain.cn`）。
6. 把这个地址填进 `apps/web/src/lib/dau.ts` 的 `DAU_ENDPOINT` 常量并打包发布即可生效。

## 查看每日活跃人数

在手机或电脑浏览器打开：
`https://<你的Worker地址>/stats?key=<你设置的STATS_KEY>`

即可看到 **今日日活（DAU）、昨日日活、近 7 日均活、近 30 天趋势柱状图、今日版本分布**。
