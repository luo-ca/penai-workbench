# Contributing to PenAI Chat

感谢你关注并参与 **PenAI Chat** 的开源建设！

## 开发环境与基本工作流

- **Node.js**：建议使用 Node.js 22+（与 [Dockerfile](Dockerfile) 一致）。
- 安装依赖并验证测试与构建：

```bash
npm ci
npm test
npm run build
```

- 本地热更新开发：

```bash
# 终端 1：启动 BFF 网关（需先配置可用的 PENAI_UPSTREAM_URL 与 CHAT_SESSION_SECRET）
npm run dev:gateway

# 终端 2：启动 Vite 前端开发服务器（默认监听 :5174 并代理 /api 与 /chat-auth 到网关）
npm run dev:web
```

## 变更要求

1. **安全红线**：
   - 不得绕过 BFF 网关的路由白名单与禁用前缀（`gateway/src/allowlist.ts`），也不得在网关中引入自由切换上游地址的参数以防 SSRF；
   - 不得将加密会话 Cookie（`penai_chat_session`）或令牌明文回传给前端脚本、URL 参数或错误响应详情；
   - 保持跨站请求同源校验与 `X-CSRF-Token` 校验完备。
2. **协议契约同步**：
   - 工作台只依赖 [spec/chat-api-v1.openapi.json](spec/chat-api-v1.openapi.json) 中声明的工作台 Bearer Token 接口；请勿引入管理控制台私有接口（如 `/api/admin/*`、`/api/system/*`、`/api/auth/*`）。
3. **测试完备**：
   - 涉及路由、安全策略、组件交互的改动，请同步补充 Vitest 单元测试并确保 `npm test && npm run build` 全部通过。

## 开源许可说明

本仓库代码按 **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** 发布，详见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。向本仓库提交 Pull Request 即表示你同意你的贡献按 `AGPL-3.0-only` 协议发布。
