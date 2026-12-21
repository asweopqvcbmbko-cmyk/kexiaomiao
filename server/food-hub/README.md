# 科小喵「今天吃什么」独立审核后端与网页控制台

零第三方依赖（仅需 Node.js 18+），可直接部署到你们自建服务器（如与 `charge.qianze.top` 同机通过 Nginx 转发）。

## 1. 一行启动

```bash
ADMIN_TOKEN="你的强密码" \
PUBLIC_BASE_URL="https://charge.qianze.top" \
PORT=8788 \
node server/food-hub/server.mjs
```

启动后：
- 网页审核控制台：`http://你的服务器IP:8788/admin`（或挂到 `https://charge.qianze.top/food-admin`）
- 公开目录接口：`GET /api/v1/food-catalog`（支持 ETag 304）
- 同学投稿接口：`POST /api/v1/food-submissions`（接收同学实拍图、菜单、昵称与头像，进入待审队列）

## 2. Nginx 反向代理片段（挂到 `charge.qianze.top`）

```nginx
location = /api/v1/food-catalog {
    proxy_pass http://127.0.0.1:8788/api/v1/food-catalog;
    proxy_set_header Host $host;
}
location = /api/v1/food-submissions {
    client_max_body_size 3m;
    proxy_pass http://127.0.0.1:8788/api/v1/food-submissions;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location /static/food-photos/ {
    proxy_pass http://127.0.0.1:8788/static/food-photos/;
}
location /food-admin {
    proxy_pass http://127.0.0.1:8788/admin;
}
location /api/admin/ {
    proxy_pass http://127.0.0.1:8788/api/admin/;
}
```

## 3. 批量导入新版 `.xlsx`

```bash
python3 scripts/import-food-xlsx.py /path/to/洛阳让我拿拿味.xlsx \
  --json-out server/food-hub/data/food-catalog.json \
  --photo-dir server/food-hub/data/uploads \
  --photo-url-prefix https://charge.qianze.top/static/food-photos
```
