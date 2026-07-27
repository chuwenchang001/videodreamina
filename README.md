# VideoDreamina

AI 广告视频生成平台。上传产品图 + 一句话描述,自动产出可投放的短视频广告:
产品理解 → 创意方向 → 分镜脚本 → 分段视频生成 → 拼接 → 烧制字幕。

技术栈:Next.js 15(App Router)+ React 19 + Prisma 6 + PostgreSQL + pg-boss。

---

## 架构

视频生成一条 run 通常要跑 5~10 分钟,**装不进任何 serverless 请求**。
所以拆成两个进程:Next 只负责秒级的 API 与页面,重活全部入队交给常驻 worker。

```
浏览器 /videos ──► Next(web 进程,秒级响应)
                     ├─ POST /api/ads/upload        上传产品图 → 对象存储
                     ├─ POST /api/ads/understand    建 run + 入队 Skill1 → runId
                     ├─ GET  /api/ads/run/[id]      轮询步骤进度 / 中间产物 / 成片 URL
                     └─ POST /api/ads/run/[id]/confirm  回写编辑后的创意 + 入队后续
                              │
                        pg-boss 队列(建在同一个 Postgres 里)
                              │
                              ▼
                     worker 进程(常驻,npm run worker)
                       Skill1 产品理解 → Skill2 创意/脚本
                       → Skill3 视频生成(分段 + extension + 拼接)
                       → Skill4 字幕烧制
```

**web 与 worker 必须连同一个 `DATABASE_URL`**(队列就在库里)。worker 可多实例
水平扩展,pg-boss 抢占式分发,不会重复消费。

### 目录

| 路径 | 说明 |
|---|---|
| `app/` | Next App Router:页面 + `app/api/*` 路由 |
| `src/skills/` | 四个 Skill 的实现(产品理解 / 创意 / 视频生成 / 字幕烧制) |
| `src/orchestrator.ts` | Skill 编排、步骤状态机 |
| `src/worker.ts` | 常驻 worker 入口 |
| `src/queue/` | pg-boss 队列封装 |
| `src/llm/` | OpenAI 兼容客户端、视频模型、拼接服务调用 |
| `src/storage/` | TOS 对象存储 |
| `src/auth/` | 邮箱密码(scrypt)+ OTP + Google SSO |
| `src/billing/`、`src/payments/` | 订阅套餐、配额、Stripe / 支付宝 / 微信支付 |
| `src/partner/` | 分销与佣金 |
| `prisma/` | 数据模型与迁移 |
| `docs/` | Pipeline 设计说明 |

---

## 快速开始

**前置**:Node.js 20+、一个 PostgreSQL 14+ 实例、一个 OpenAI 兼容的模型服务(需支持读图与文生视频)。

```bash
# 1. 安装依赖(postinstall 会自动 prisma generate)
npm install

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env,至少填齐 DATABASE_URL / OPENAI_API_KEY / VIDEO_MODEL / AUTH_SECRET

# 3. 建表
npx prisma migrate deploy

# 4. 起两个进程(分别开一个终端)
npm run dev        # web,http://localhost:3000
npm run worker     # 常驻 worker,处理队列
```

打开 http://localhost:3000/videos 即可走完整流程。

生产构建:

```bash
npm run build
npm run start      # web
npm run worker     # worker(独立进程,建议用 pm2 / systemd / 容器守护)
```

---

## 环境变量

完整清单与逐项说明见 [`.env.example`](.env.example)。最小可跑集合:

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | Postgres 连接串,web 与 worker 必须一致 |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | OpenAI 兼容端点,模型需支持读图 |
| `VIDEO_MODEL` | 文生视频模型名 |
| `AUTH_SECRET` | 会话/OTP 签名密钥,`openssl rand -base64 32` |
| `APP_URL` | 站点对外地址,用于邮件链接与 OAuth 回调 |

未配置的可选服务会**自动降级而非崩溃**:

| 未配置 | 行为 |
|---|---|
| TOS 五项 | 不做持久化转存,直接用模型返回的临时 URL(通常 24h 失效) |
| `STITCH_API_*` | 不拼接,保留各分段视频,成片取第一段 |
| `SUBTITLE_API_BASE` | 跳过烧字,保留无字幕成片(除非 `SUBTITLE_BURN_REQUIRED=true`) |
| `RESEND_API_KEY` | 验证码只打印到日志 |
| `NEXT_PUBLIC_ASSET_BASE` | 落地页 showcase 显示内置占位图(仓库不含样例素材) |
| Stripe 两项 | 订阅/结账入口整体关闭 |
| 支付宝 / 微信各项 | 对应支付方式不显示 |

---

## 需要自建的两个外部服务

拼接与烧字是两个独立的 HTTP 服务(FFmpeg 活),本仓库不含其实现。
不配置也能跑(见上面的降级表);要完整体验请按下面契约自行部署,再填对应环境变量。

### 视频拼接 `STITCH_API_URL`

按顺序把多段视频合成一条,**同步**返回。

```
POST ${STITCH_API_URL}
Authorization: Bearer ${STITCH_API_TOKEN}
Content-Type: application/json

  → { "videos": ["https://.../seg1.mp4", "https://.../seg2.mp4"] }
  ← { "success": true,
      "final_video_url": "https://.../final.mp4",
      "job_id": "...",          // 可选
      "segments": 2,            // 可选
      "mode_used": "concat",    // 可选
      "elapsed_seconds": 12 }   // 可选
```

`success` 非 true 或缺 `final_video_url` 即视为失败。实现见 `src/llm/stitch.ts`。

### 字幕烧制 `SUBTITLE_API_BASE`

**异步**:提交任务拿 `task_id`,再轮询到终态。

```
POST ${SUBTITLE_API_BASE}/api/subtitle/burn
  → { "video_url": "https://.../final.mp4",
      "language": "th",          // th/zh/ja/ko/... 或 "auto"
      "style": "default" }
  ← { "task_id": "..." }

GET ${SUBTITLE_API_BASE}/api/subtitle/task/{task_id}
  ← { "status": "processing" }
  ← { "status": "success", "video_url": "https://.../subtitled.mp4" }
  ← { "status": "failed", "error": "..." }
```

调用方每 3 秒轮询一次,10 分钟超时。字体由服务端按 `language` 自行选择
(th→Noto Sans Thai,zh→Noto Sans CJK TC,ja→CJK JP,ko→CJK KR,其余→Noto Sans)。
实现见 `src/skills/subtitle-burn.ts`。

---

## 部署要点

- **worker 不能放 Vercel** 之类的 serverless 平台(单请求几十秒上限,装不下十分钟的视频生成)。
  web 可以上 Vercel,worker 放一台常驻 VPS / 容器 / Render / Railway / Fly,配相同的环境变量。
- 反向代理记得放开上传体积(产品图),nginx 里 `client_max_body_size 20M;`,
  并把 `proxy_read_timeout` 调到 300s 以上。
- Stripe webhook 指向 `${APP_URL}/api/payments/webhook`,
  订阅事件 `customer.subscription.*` 与 `checkout.session.completed`。
- 换模型请同步更新 `src/config/pricing.ts` 的单价表,否则成本估算会留空(不影响流程)。

`ADS_DEPLOY.md` 有更详细的 `/videos` 链路部署说明。

---

## 安全

- 本仓库**不含任何密钥**。所有凭据走环境变量,`.env` 已在 `.gitignore` 中。
- 部署时请自行申请各服务的 key,不要复用他人凭据。
- `AUTH_SECRET` 必须是高熵随机串;用弱值会让会话与 OTP 可被伪造。
- 生产环境务必用 Stripe 的 live key 之前先在 test 模式跑通全流程(live = 真实扣款)。
