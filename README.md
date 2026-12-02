# 映物 · 商品图 Agent

Next.js App Router + React 的独立商品图创作工作台。浏览器通过本站服务端接入 Dify Chatflow，没有 iframe。

- 产品介绍（GitHub Pages）：https://bennykb0824-prog.github.io/yingwu-product-agent/
- 在线生成器（Vercel）：https://yingwu-product-agent.vercel.app/

## 介绍页维护

`docs/` 是独立的静态介绍页，包含功能说明、使用流程、可切换的真实生成示例与在线工作台入口。GitHub Pages 从 `main` 分支的 `/docs` 发布，不包含服务端接口或密钥。修改此目录并推送到 `main` 后会自动更新介绍页；不影响现有 Vercel 生成器。页面素材位于 `docs/assets/`，为本项目已验证的 AI 生成示例。

本地预览介绍页：`python3 -m http.server 4173 --bind 127.0.0.1 --directory docs`。

## 本地启动

```sh
npm ci
node scripts/configure-key.mjs  # 首次配置；输入隐藏，生成 AES-256-GCM 密文
npm run dev
```

打开 http://localhost:3000 。已有 `.env.local` 时无需重新配置。生产模式：`npm run build && npm start`。

## 功能

- 一个描述输入框；商品图上传 / 拖放、7 种比例、3 种场景、1–4 张（默认 2）。
- 浏览器将图片缩放至最长边 2560，再调整 JPEG 质量，确保上传 ≤ 3,000,000 字节。HEIC/HEIF 在浏览器动态加载解码器后转换。去除原图元数据；透明部分铺白。
- `/api/generate` 验证参数，先调用 `/files/upload`，再调用 `/chat-messages`（SSE）。
- 使用已通过 `/parameters` 核实的变量 `product_image`、`ratio`、`scene`、`count`。
- 真实节点标题和耗时，无虚构百分比；图片墙、原图预览、独立下载、明确失败提示和重试。
- 每张图片独立调用一次 Chatflow（并行，`count=1`），对已结束但未出图的单张任务最多补充生成一次；“两种都要”且数量≥2 时交替分配纯商品 / 人机交互场景。若选择 1 张，“两种都要”由 Dify 在单幅画面中解释。每次生成创建独立 Dify 会话，保证新图片和选项生效。页面保留本次打开期间的创作记录；刷新后不保留，不提供跨设备历史或 Dify 跨轮记忆。

## 密钥与下载

API Key 通过 AES-256-GCM 加密，环境变量分别存密文 `DIFY_API_KEY_ENCRYPTED` 和 32 字节包装密钥 `DIFY_ENCRYPTION_KEY`。两者均仅服务端可用，无 `NEXT_PUBLIC_` 前缀；模块使用 `server-only` 阻止客户端导入。Vercel 使用 Sensitive 环境变量保存。客户端没有明文、密文或解密密钥。`.env.local` 被 Git 与部署忽略规则排除。

生成图片按所选比例居中裁切（模型返回的比例可能略有偏差），显示与 PNG 下载一致。生成图片使用服务端签名的下载链接，本站图片代理避免跨域下载变成打开新标签。签名有效期 24 小时，上游文件若提前失效也会影响下载，请生成后及时保存。本项目没有图床、数据库、永久归档或额外用户系统，部署保留 Vercel 默认访问保护。

## Vercel

项目：`yingwu-product-agent`，团队：`bennykb0824-8338`。Node.js 24，Fluid Compute，生成接口 `maxDuration = 300`；应用在 285 秒停止等待并提示重试。每个图片请求上限 3 MB，低于 Vercel 4.5 MB 请求体上限。文件经本站服务端上传到用户配置的 Dify 服务。

## 手动验收

1. 上传商品照，看到预览和压缩后的大小；用大于 3 MB 的手机照片检查仍可上传。
2. 确认 7 种比例、3 种场景及 1–4 张选项，默认 2 张。
3. 生成时看到当前 Dify 节点和耗时；结束后展示对应图片，逐张下载能打开。
4. 修改描述/选项，使用同一商品再次生成；或新建创作换商品。
5. 在手机宽度检查按钮、参数、图片墙；失败时应能看到原因并重新提交。
6. 浏览器网络面板只应向本站 `/api/generate`、`/api/image` 请求；前端包不包含 Dify 密钥。

按照要求未编写自动化测试。构建、真实生成与浏览器手动检查结果见 `artifacts/verification.md`。

## 官方 API 来源

- [应用参数](https://docs.dify.ai/en/api-reference/applications/get-app-parameters)
- [上传文件](https://docs.dify.ai/en/api-reference/files/upload-file)
- [Chatflow 对话与 SSE](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message)
- [命名文件变量](https://docs.dify.ai/en/cloud/use-dify/nodes/user-input#file-input)
