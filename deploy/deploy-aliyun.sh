#!/usr/bin/env bash
set -e

echo "=========================================="
echo "  河科汇校园共享平台 · 阿里云一键部署脚本"
echo "=========================================="

# 1. 检查 Node.js 版本（要求 >= 22.18 或 24+ 以原生支持 server.mjs 运行 .ts）
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node.js 24 LTS！"
  exit 1
fi

NODE_VER=$(node -v)
echo "[环境] 检测到 Node.js 版本: $NODE_VER"

# 2. 创建持久化数据与日志目录
mkdir -p data logs backups

# 2.1 部署前自动备份数据与上传文件（可用 backups/ 目录手工回滚整站数据）
if [ -f data/campus_hub_db.json ]; then
  STAMP=$(date +%Y%m%d-%H%M%S)
  mkdir -p "backups/$STAMP"
  cp data/campus_hub_db.json "backups/$STAMP/" 2>/dev/null || true
  if [ -d data/snapshots ]; then
    cp -r data/snapshots "backups/$STAMP/" 2>/dev/null || true
  fi
  echo "[备份] 已归档当前数据到 backups/$STAMP"
  # 仅保留最近 20 份部署备份
  ls -1dt backups/*/ 2>/dev/null | tail -n +21 | xargs -r rm -rf
fi

# 3. 安装依赖并构建前端生产产物（需保留 devDependencies 中的 tsc 与 vite）
echo "[构建] 正在安装依赖..."
npm ci || npm install
echo "[构建] 正在编译前端生产包 dist/..."
npm run build

# 4. 安装或检查 PM2
if ! command -v pm2 >/dev/null 2>&1; then
  echo "[环境] 正在全局安装 pm2..."
  npm install -g pm2
fi

# 5. 使用 PM2 启动或重启服务
echo "[启动] 正在通过 PM2 启动全栈服务 (端口 3000)..."
pm2 start deploy/ecosystem.config.cjs --update-env || pm2 reload deploy/ecosystem.config.cjs --update-env
pm2 save

echo "=========================================="
echo "  部署成功！本地服务已运行在 http://127.0.0.1:3000"
echo "  持久化数据路径: $(pwd)/data/campus_hub_db.json"
echo "  查看运行日志: pm2 logs haust-campus-hub"
echo "=========================================="
