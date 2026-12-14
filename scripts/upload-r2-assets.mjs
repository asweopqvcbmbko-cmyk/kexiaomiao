/**
 * Cloudflare R2 静态资产批量上传脚本（支持上传 r2-assets/uploads/ 下所有 PDF/DOCX 与资质核验图片）
 *
 * 使用前请配置环境变量（或使用 wrangler / aws s3 cli）：
 *   R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
 *   R2_BUCKET=hekehui-files
 *   AWS_ACCESS_KEY_ID=<R2_ACCESS_KEY_ID>
 *   AWS_SECRET_ACCESS_KEY=<R2_SECRET_ACCESS_KEY>
 *
 * 运行示例：
 *   node scripts/upload-r2-assets.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const endpoint = process.env.R2_ENDPOINT;
const bucket = process.env.R2_BUCKET;
const uploadsDir = path.resolve(process.cwd(), 'r2-assets', 'uploads');

if (!endpoint || !bucket) {
  console.error('❌ 请先设置环境变量 R2_ENDPOINT 与 R2_BUCKET（以及 AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY）');
  process.exit(1);
}

if (!fs.existsSync(uploadsDir)) {
  console.error(`❌ 目录不存在：${uploadsDir}`);
  process.exit(1);
}

console.log(`🚀 正在同步 ${uploadsDir} 至 s3://${bucket}/uploads/ ...`);
execFileSync(
  'aws',
  [
    's3',
    'sync',
    uploadsDir,
    `s3://${bucket}/uploads/`,
    '--endpoint-url',
    endpoint,
    '--cache-control',
    'public, max-age=31536000, immutable',
  ],
  { stdio: 'inherit' },
);
console.log('✅ R2 静态资源同步完成。');
