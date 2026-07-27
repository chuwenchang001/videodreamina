# 广告生成前端 `/ads` — 运行与部署

Next.js 全栈应用:页面 `/videos`(旧路径 `/ads` 会重定向),API `/api/ads/*`。重活(Skill1/2/3)**不在请求里跑**,全部入队给常驻 **worker** 处理,前端轮询进度。

## 架构

```
浏览器 /ads ──► Next API(Vercel,秒级)
                 ├─ POST /api/ads/upload      上传图片 → TOS,返回 URL
                 ├─ POST /api/ads/understand  建 run + 入队 Skill1 → runId
                 ├─ GET  /api/ads/run/[id]    轮询:步骤进度 / Skill1输出 / 成片URL
                 └─ POST /api/ads/run/[id]/confirm  覆盖编辑后的创意方向 + 入队 Skill2+3
                          │
                    pg-boss 队列(Postgres)
                          │
                 ┌────────┴─────────┐
                 ▼                  ▼
            Worker(常驻,非 Vercel):npm run worker
            understand → Skill1     produce → Skill2(脚本)+ Skill3(视频/extension/拼接)
```

⚠️ **Vercel serverless 单请求最长几十秒,装不下 ~10 分钟的视频生成。** 所以 worker 必须跑在常驻进程上(一台小 VPS / 容器 / Render / Railway / Fly),连同一个 `DATABASE_URL`。Vercel 只跑前端 + 轻量 API。

## 本地开发

```bash
npm install
# 两个进程:
npm run dev        # 前端 + API,默认 http://localhost:3000/ads
npm run worker     # 常驻 worker,处理队列里的 Skill1/2/3
```

## 环境变量(web 与 worker 都要配)

完整清单见项目根目录的 `.env.example`,这条链路至少需要:

```
DATABASE_URL=postgres://...           # 同一个库(pg-boss 队列也在这)
OPENAI_API_KEY=...                    # OpenAI 兼容端点的 key
OPENAI_BASE_URL=...                   # 留空则走 OpenAI 官方
OPENAI_MODEL=...                      # 多模态文本(读图+理解)
VIDEO_MODEL=...                       # 文生视频模型
TOS_REGION=...  TOS_ENDPOINT=...  TOS_BUCKET=...  TOS_ACCESS_KEY=...  TOS_SECRET_KEY=...
STITCH_API_URL=...                    # 自建拼接服务,契约见 README
STITCH_API_TOKEN=...                  # 高熵随机串
```

## 部署(Vercel + 独立 worker)

1. 把本仓库导入 Vercel,配置上面的环境变量。
2. 路由方式二选一:
   - **本应用独占域名**:页面就是 `/ads`,直接生效。
   - **与现有主站共存**:在主站(或 Vercel)加 rewrite,把 `/ads` 与 `/api/ads/*` 代理到本项目;或给本项目设 `basePath: '/ads'` 再作为子路径应用部署。
3. **单独部署 worker**(不要放 Vercel):在常驻主机上 `npm run worker`,配相同环境变量。可多实例水平扩展(pg-boss 抢占式分发)。
4. 数据库先迁移:`npm run db:deploy`。

## 交互流程(对应前端三步)

1. 上传产品图 + 填描述/平台/视频类型 → 跑 **Skill1**。
2. 展示创意方向,**全部可改**(表单 + "高级:编辑完整 JSON")→ 确认。
3. 覆盖写回 Skill1 输出 → 自动 **Skill2+3**(脚本→分段视频→extension→拼接)→ 成片播放。
