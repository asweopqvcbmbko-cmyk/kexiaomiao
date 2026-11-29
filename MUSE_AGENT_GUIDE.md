# Muse / AI 智能网站管家操作手册 (MUSE_AGENT_GUIDE.md)

本文件专为 **Muse**（或其它协助管理本网站的 AI Agent / 自动化协作程序）编写。当你阅读本仓库时，请严格遵守以下规则和操作指南。

---

## 一、平台基本信息与规范

- **网站名称**：河科汇 · 河南科技大学校园综合信息服务平台
- **线上地址**：`https://dynamic-sunburst-79ebcd.netlify.app/`
- **当前核心板块**：
  1. `learning`：学习资料区
  2. `competition`：竞赛项目区
  3. `notices`：官网信息发布
  *(注：`parttime` 兼职就业 与 `market` 二手交易当前处于冻结下线状态，非站长明确要求请勿在导航和页面激活展示)*
- **校区范围规范**：
  - 本项目校区**仅限**「**开元校区**」与「**西苑校区**」，严禁在新增或修改内容中引入其他校区。

---

## 二、管理员权限与安全规则（最高优先级）

1. **绝对禁止公开管理后台入口**：
   - `src/components/Header.tsx` 中的普通用户导航栏内**不得**添加“管理后台”按钮。
   - 普通用户页面必须保持清爽、纯粹。
2. **站长口令位置（已加固，务必遵守）**：
   - 口令**不再出现在任何源码或前端产物中**，只从服务器环境变量 `ADMIN_ACCESS_CODE` 读取（本地放 `.env`，参考 `.env.example`）。
   - 校验通过后由 `netlify/functions/forum.ts` 签发 HMAC 签名令牌，前端仅持有令牌；禁止把口令写回前端、日志或文档。
   - 未配置口令时管理功能自动关闭（fail-closed）。**禁止**写死默认口令，也禁止恢复 `ALLOW_LEGACY_ADMIN_CODE=1`。
3. **后台访问方式**：
   - 携带 URL 查询参数 `?admin`。
   - 或个人中心底部点击「站长登录」输入口令。

---

## 三、常用运维操作指南

### 1. 发布一条新的官网公告/教务通知
- 打开 `src/data/mockData.ts` 中的 `INITIAL_NOTICES` 数组，在最前面追加对象：
```typescript
{
  id: 'notice-' + Date.now(),
  title: '【教务处】通知标题',
  department: '教务处', // 或 学生工作部、校图书馆、团委
  date: '2026-11-28',
  tag: '置顶通知', // 标签名
  type: 'urgent', // urgent | normal
  summary: '简要描述内容...',
  content: '详细通知全文...',
  url: 'https://jwc.haust.edu.cn/...'
}
```

### 2. 新增一份学习资料
- 打开 `src/data/mockData.ts` 中的 `INITIAL_MATERIALS` 数组追加对象：
```typescript
{
  id: 'mat-' + Date.now(),
  title: '课程名称 · 资料标题',
  course: '高等数学 / 大学物理 / 计算机网络等',
  college: '数学与统计学院 / 软件学院等',
  campus: '开元校区', // 必须是 '开元校区' 或 '西苑校区'
  grade: '大一 / 大二 / 大三 / 通用',
  format: 'PDF',
  downloads: 0,
  likes: 0,
  date: '2026-11-28',
  link: 'https://pan.baidu.com/...' // 网盘提取链接
}
```

### 3. 发布一条竞赛组队信息
- 打开 `src/data/mockData.ts` 中的 `INITIAL_COMPETITIONS` 数组追加对象：
```typescript
{
  id: 'comp-' + Date.now(),
  name: '竞赛全称（如：第十八届蓝桥杯全国软件和信息技术专业人才大赛）',
  category: '国家级A类 / 省级重点 / 创新创业',
  deadline: '2026-12-31',
  status: '招募中',
  lookingFor: ['前端开发', '算法设计', '路演答辩'],
  campus: '开元校区',
  contact: '微信/QQ 联系方式'
}
```

---

## 四、代码修改与发布流程（自动化发布）

1. **依赖与构建验证**：
   任何代码变更后，在本地执行验证命令：
   ```bash
   npm run build
   ```
   确保无 TypeScript 语法报错与构建异常。
2. **推送更新**：
   提交并推送到远端仓库：
   ```bash
   git add .
   git commit -m "feat/fix: 描述你的修改"
   git push origin main
   ```
3. **生效时间**：
   推送后 Netlify 会自动捕获并云端打包，约 30~60 秒内线上正式站点自动更新生效。

---

## 五、安全加固约束（改代码前必读）

1. **不得削弱防护**：`netlify/functions/security.ts` 中的限流阈值、令牌有效期、清洗规则属安全基线，调整需站长确认。
2. **新增写接口必须**：走 `guardPostRate()` 限流、用 `sanitizeLine/sanitizeText/sanitizeId` 清洗入参、在 `acquireLock('campus-write')` 内完成读-改-写。
3. **管理类接口必须**：用 `isAdminRequest(req, body)` 判定，禁止读取明文 `adminCode`。
4. **CORS 不得改回 `*`**：白名单走 `ALLOWED_ORIGINS`。
5. **验证方式**：`npm run build` 通过后启动服务，执行 `npm run security:test`，必须 19/19 通过再提交。
