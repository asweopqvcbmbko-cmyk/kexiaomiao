# 《科小喵（HAUST 校园助手）数据流向与隐私安全自查说明》

- **应用名称**：科小喵（Android 包名：`cn.edu.haust.campusassistant`）
- **当前版本**：v0.4.0（`versionCode 46`）
- **开源仓库**：https://github.com/asweopqvcbmbko-cmyk/kexiaomiao
- **文档日期**：2026 年 12 月 21 日
- **编制目的**：响应学校关于校园数据安全与隐私保护的核查要求，完整说明客户端数据流向、本地加密机制、全量外部通信域名、系统权限清单及第三方抓包复核方式。

---

## 一、核心安全结论（可直接核验）

1. **零云端账号存储、零第三方认证中转**
   - 本软件为**纯端侧开源客户端**，不存在任何用于接收、中转、代理或存储学生学校账号、密码、Cookie、Session、课表、成绩、考试或校园卡信息的自建后台服务器。
   - 所有校园业务请求均由用户手机本地直接发往河南科技大学及学习通官方服务器（`*.haust.edu.cn`、`*.chaoxing.com`、`h5cloud.17wanxiao.com`）。
2. **「记住密码」仅限本机硬件/系统级加密存储**
   - 若用户主动勾选记住密码，凭据仅通过 Android 原生 **AndroidKeyStore + `AES/GCM/NoPadding`（128 位认证标签）** 加密后存于应用私有 `SharedPreferences`，密钥由系统安全模块托管且永不导出；同时 `AndroidManifest.xml` 已显式禁用系统备份（`android:allowBackup="false"`）。
   - 用户可随时在「我的 → 存储与账号安全」一键清空已保存凭据与全部本地缓存。
3. **非校方外联服务与学校账号物理隔离**
   - 充电桩查询、软件更新检查、匿名页面访问统计均与教务/学习通会话完全隔离，**不携带学号、姓名、手机号、密码、Cookie 或 GPS 坐标**。
4. **全量开源、随时配合审计与抓包**
   - 全部前端代码与 Android 原生插件代码均公开托管于 GitHub，欢迎学校信息中心与网安老师随时开展源码审计或真机抓包验证。

---

## 二、核心数据流向图

```mermaid
flowchart LR
  User["学生手机（科小喵 App）"]

  subgraph Official["一、校方及官方学习平台（端侧直连，无中转）"]
    CAS["统一身份认证 / WebVPN<br/>cas.haust.edu.cn / vpn.haust.edu.cn"]
    EAMS["教务 / 门户 / 空教室 / 支付<br/>jwgl / i / idle-classroom / cwpay"]
    COL["学校与 30 个学院公开官网<br/>www / jwc / *.haust.edu.cn"]
    CX["超星学习通官方<br/>*.chaoxing.com"]
    WX["完美校园（空调电量）<br/>h5cloud.17wanxiao.com"]
  end

  subgraph Local["二、纯本机加密与离线存储（不出本机）"]
    KS["AndroidKeyStore AES-GCM<br/>可选本机记住密码"]
    CACHE["本地缓存 / 离线地图 / 诊断环<br/>课表缓存、脱敏日志（不自动上传）"]
  end

  subgraph ThirdParty["三、非校方公开服务（与学号/凭据完全隔离）"]
    GH["GitHub Releases / 加速代理<br/>仅拉取公开版本清单与 APK"]
    CHG["充电桩服务 charge.qianze.top<br/>仅传本机随机匿名设备 ID"]
    UM["匿名统计 cloud.umami.is<br/>仅页面路径与版本号（可一键关闭）"]
    RES["公开学习资料与投稿审核<br/>files / ugc.luoyangcampus.cn / 导航 / 快递"]
  end

  User -- "账号/Cookie 仅直连官方" --> Official
  User -- "加密落盘，allowBackup=false" --> Local
  User -- "零学号 / 零密码 / 零 Cookie" --> ThirdParty
```

---

## 三、全量外部通信域名清单（按源码逐条盘点）

以下为 `apps/web/src` 与 Android 原生插件中引用的**全部外部域名**，无任何隐藏接口：

### 1. 河南科技大学及官方合作平台（用户手机直连）
| 域名 | 用途说明 | 涉及数据 |
|---|---|---|
| `cas.haust.edu.cn`、`cas-haust-edu-cn-s.haust.edu.cn`、`vpn.haust.edu.cn` | 统一身份认证与 WebVPN 登录 | 用户本人认证会话，仅直连校方 |
| `jwgl-haust-edu-cn-s.haust.edu.cn` | 教务系统课表与考试安排读取 | 用户本人课表/考试，仅存本机 |
| `i-haust-edu-cn-s.haust.edu.cn` | 我i科大首页校园卡余额只读展示 | 用户本人余额，仅存本机 |
| `cwpay.haust.edu.cn` | 宿舍照明电表绑定与电量查询 | 宿舍房间号与电量读数 |
| `idle-classroom.haust.edu.cn` | 空闲教室实时查询 | 教学楼空闲教室状态 |
| `www.haust.edu.cn`、`jwc.haust.edu.cn`、`*.haust.edu.cn`（30 个学院官网） | 校内公开通知公告与学院公开页面 | 学校公开网页内容 |
| `passport2.chaoxing.com`、`mooc1/mooc2/mobilelearn/pan-yz/stat2-ans.chaoxing.com` | 学习通作业、考试、课程待办读取 | 用户本人学习通会话，直连超星 |
| `h5cloud.17wanxiao.com` | 宿舍空调电表查询（完美校园官方） | 空调电表房间与电量读数 |

### 2. 非校方公开服务（与学号、密码、Cookie 彻底隔离）
| 域名 | 用途说明 | 发送字段与隐私边界 |
|---|---|---|
| `github.com`、`raw.githubusercontent.com`、`edgeone.gh-proxy.com`、`gh-proxy.com`、`ghfast.top`、`cdn.jsdelivr.net` | 拉取公开 `update-manifest.json`、版本更新包及公开资源 | 只读 GET 请求，**不上传任何用户数据** |
| `charge.qianze.top`、`charge-read-{1101,1160,1307,9028}.qianze.top` | 校内电动车充电桩空闲状态、收藏、空口提醒与公开致谢名单 | 仅发送本机随机生成的匿名设备凭证（`X-Visitor-Id` / 设备令牌）与站点编号，**严禁也不包含任何学号/姓名/学校 Cookie** |
| `cloud.umami.is` | 匿名日活（DAU）与功能页访问计数 | 仅发送白名单路径（如 `/launch`、`/home`）、版本号与屏幕分辨率；**绝不上传学号、姓名、密码、Cookie、GPS 或硬件设备号**；在「我的 → 关于应用 → 隐私许可」支持一键关闭，关闭后零请求 |
| `files.luoyangcampus.cn`、`docs.qq.com` | 河科汇公开学习资料索引与在线文档预览 | 公开学习资料只读请求 |
| `ugc.luoyangcampus.cn` | 河科汇学习资料投稿初审与社区异常资料举报（仅用户主动点击投稿/举报时通信） | 仅上传用户自愿提交的公开学习资料文件、课程元信息、可选匿名署名或异常资料举报原因，**绝不携带学号、姓名、密码、学校 Cookie 或 GPS** |
| `uri.amap.com`、`map.baidu.com`、`api.map.baidu.com`、`h5.m.taobao.com`、`pages-fast.m.taobao.com`、`m.pinduoduo.net`、`mobile.yangkeduo.com`、`order.jd.com`、`m.dewu.com`、`app.kwaixiaodian.com` | 用户主动点击「地图导航」或「取件快码」时唤起对应外部应用/网页 | 仅在用户点击后跳转外部 App，后台不主动请求 |

---

## 四、Android 系统权限最小化清单

来源：`mobile/android/app/src/main/AndroidManifest.xml`。应用**不申请**通讯录、短信、通话记录、相机、麦克风、相册读取、设备 IMEI/OAID 等任何敏感个人权限：

| 权限名称 | 实际用途 |
|---|---|
| `INTERNET` | 访问学校官网、学习通及充电桩等网络服务 |
| `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` | 仅在用户主动点击定位时获取校内地图位置与计算到充电桩步行距离，**纯本机计算，绝不上传坐标** |
| `POST_NOTIFICATIONS` / `POST_PROMOTED_NOTIFICATIONS` | 上课提醒、充电空口提醒及 Android 16 实况胶囊通知 |
| `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_SPECIAL_USE` | 上课进度倒计时与充电进度实时状态栏展示 |
| `SCHEDULE_EXACT_ALARM` / `RECEIVE_BOOT_COMPLETED` / `WAKE_LOCK` / `REQUEST_IGNORE_BATTERY_OPTIMATIONS` | 本地定时上课提醒与重启后恢复日程闹钟 |
| `ACCESS_NOTIFICATION_POLICY` / `MODIFY_AUDIO_SETTINGS` | 用户主动开启「上课自动静音」时切换勿扰模式 |
| `REQUEST_INSTALL_PACKAGES` | 应用内确认更新后唤起系统安装器安装官方签名 APK |
| `WRITE_EXTERNAL_STORAGE`（仅 `maxSdkVersion="28"`） | 仅兼容 Android 9 及以下保存图片到相册 |

---

## 五、关键源码审计索引（均可在 GitHub 公开仓库直接核对）

| 审计关注点 | 源码路径 | 核心实现说明 |
|---|---|---|
| 本机加密凭据存储 | `mobile/android/app/src/main/java/cn/edu/haust/campusassistant/SchoolCredentialsPlugin.java` | 使用 `AndroidKeyStore` 生成密钥 + `AES/GCM/NoPadding` 加密，仅存本机私有目录 |
| 教务与学习通直连窗口 | `mobile/android/app/src/main/java/cn/edu/haust/campusassistant/SchoolBrowserPlugin.java` | 本地 WebView 直连学校官方域名，登录/支付域名不注入任何额外脚本 |
| 教务/学习通/电费适配层 | `apps/web/src/android/api.ts`、`apps/web/src/android/lib/auth-flow.ts` | 全部请求直连 `*.haust.edu.cn` / `*.chaoxing.com`，切账号时同步清理内存与持久会话 |
| 充电桩隔离与域名白名单 | `apps/web/src/android/lib/charge-backend.ts` | 硬编码校验目标域名必须为 `charge.qianze.top` 或指定读节点，仅使用匿名随机设备 ID |
| 匿名统计与隐私开关 | `apps/web/src/lib/dau.ts` | 白名单事件上报，无任何个人标识字段，受「匿名使用统计」开关统一控制 |
| 诊断日志自动脱敏 | `apps/web/src/lib/diagnostics.ts` | 自动正则抹除学号（8–16 位数字）、手机号、邮箱、JWT、密码、Cookie、Token、JSESSIONID 与 URL 参数，且仅在用户手动复制时导出 |
| 权限与禁备份声明 | `mobile/android/app/src/main/AndroidManifest.xml` | `android:allowBackup="false"`，最小化权限集 |

---

## 六、第三方抓包复核指引（供网信办/老师现场验证）

老师可使用 **Charles / mitmproxy / Reqable / 路由器抓包** 对安装有科小喵 `v0.4.0`（固定签名 SHA-256：`639852e5e86ca7d81424f0e23872e4499657e26409b4bf9e90ee26c1c22ddeb0`）的测试机进行全流程抓包：

1. **验证登录流程（教务 + 学习通）**：
   - 发起登录操作，观察所有包含用户名、密码或 `CASTGC` / `JSESSIONID` / `Cookie` 的请求。
   - **预期结果**：100% 仅发往 `cas.haust.edu.cn`、`vpn.haust.edu.cn`、`*.haust.edu.cn` 及 `*.chaoxing.com`，不会向任何第三方域名发送登录凭据或校园业务数据。
2. **验证非校方域名载荷**：
   - 检查发往 `charge.qianze.top` 和 `cloud.umami.is` 的请求头与请求体。
   - **预期结果**：请求体中不含任何学号、姓名、手机号、Cookie、成绩或 GPS 位置信息；在「我的 → 关于应用 → 隐私许可」关闭「匿名使用统计」后，对 `cloud.umami.is` 的请求数量严格为 **0**。
3. **验证本机清理能力**：
   - 在「我的 → 存储与账号安全」点击清除凭据与退出登录后，本机私有存储中的密文凭据与 Cookie 会被立即销毁。

---

## 七、主动配合整改承诺

我们充分理解并尊重学校对校园网络安全、统一身份认证安全及师生个人信息保护的管理要求。针对以下可能涉及管理边界的功能，若学校有明确规范要求，开发团队承诺**第一时间配合调整或下线**：

1. **学院官网公开师资汇总模块（`mentors.json`）**：数据虽全部取自各学院官网公开页面，如学校认为不宜在第三方客户端离线汇总教师公开邮箱与名录，我们可立即移除离线数据与抓取脚本，仅保留各学院官网页面跳转入口。
2. **本机记住密码 / 自动填充登录**：如学校出于统一身份认证安全规范不建议客户端提供本地自动填充，我们可立即移除该功能，改为纯手动在官方认证页面输入登录。
3. **匿名访问统计（`cloud.umami.is`）**：如学校要求校园相关工具不接入外部统计节点，我们可直接彻底移除统计模块。

欢迎学校信息中心与网安老师随时审阅源码、开展实机抓包并提出指导意见，我们将全力配合落实。
