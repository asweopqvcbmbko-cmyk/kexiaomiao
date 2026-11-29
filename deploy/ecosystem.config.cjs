// PM2 进程配置：口令、令牌密钥与跨域白名单全部来自服务器环境变量，仓库内不保留任何明文口令
const requiredEnv = ['ADMIN_ACCESS_CODE', 'ADMIN_TOKEN_SECRET'];
const missing = requiredEnv.filter(
  (key) => !process.env[key] || String(process.env[key]).trim().length === 0
);
if (missing.length > 0) {
  // 仅告警不退出：服务仍可启动，但管理员功能会按 fail-closed 策略自动关闭
  console.warn(`[pm2] 缺少环境变量: ${missing.join(', ')}，管理员功能将不可用`);
}

module.exports = {
  apps: [
    {
      name: 'haust-campus-hub',
      script: 'server.mjs',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: Number(process.env.PORT || 3000),
        // 站长口令：仅存于服务器环境变量 / .env，禁止写入代码与 git
        ADMIN_ACCESS_CODE: process.env.ADMIN_ACCESS_CODE || '',
        // 管理员令牌 HMAC 密钥：建议 openssl rand -hex 32 生成后长期固定
        ADMIN_TOKEN_SECRET: process.env.ADMIN_TOKEN_SECRET || '',
        // 跨域白名单，逗号分隔；留空表示仅允许同源访问
        ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '',
        // 明文口令直连管理接口的兼容开关，默认关闭
        ALLOW_LEGACY_ADMIN_CODE: '0',
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
