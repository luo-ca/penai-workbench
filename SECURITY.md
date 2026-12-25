# Security Policy

## 漏洞报告（负责任披露）

如果你在 **PenAI Chat**（Web SPA 或 BFF 网关）中发现安全漏洞，请**勿直接在公开 Issue 或 Pull Request 中披露利用细节**，以免影响已部署用户的连接与令牌安全。

请通过以下方式私密反馈：
- 使用本开源仓库的 GitHub **Private Vulnerability Reporting**（Security → Advisories → Report a vulnerability），或
- 联系维护团队安全邮箱，并附带复现步骤、影响范围及建议修复方案。

> **重要提醒**：提交任何 Issue、讨论或日志截图前，请务必删除或脱敏：
> - 工作台访问令牌（`pai_chat_...`）及 `CHAT_SESSION_SECRET`；
> - 内部上游地址 `PENAI_UPSTREAM_URL`；
> - 业务目标资产、漏洞详情报告与原始执行日志。

---

## 生产安全部署基线

在公网或多人共享网络部署本工作台时，请务必遵循以下安全要求：

1. **全链路 HTTPS 与 Cookie 保护**：
   - 在前置反向代理（Nginx / Caddy / 云负载均衡）终结 TLS；
   - 生产环境保持 `CHAT_COOKIE_SECURE=true`，且为 `CHAT_SESSION_SECRET` 配置至少 32 字节的高熵随机密钥（例如 `openssl rand -hex 32`）。
2. **严格限制可信代理**：
   - 仅将 `CHAT_TRUSTED_PROXIES` 设置为实际前置反代的固定 IP / CIDR（默认 `127.0.0.1`），切勿设为 `0.0.0.0/0` 或任意泛通配网段。
3. **上游 PenAI Core 管理面隔离**：
   - 若上游 `PenAI Core` 需要接入本工作台，强烈建议为工作台接入单独暴露一个上游实例并开启 `ENABLE_ADMIN_CONSOLE_SURFACE=false`、`ENABLE_API_DOCS=false`、`EXPOSE_READY_DETAILS=false`；
   - 管理控制台（`/admin`、`/api/auth/*`、`/api/admin/*`、`/api/system/*`）应仅限内网 / VPN / 零信任网络访问，勿与工作台共用公网入口。
4. **最小权限访问令牌**：
   - 使用 `multi_user` 模式连接工作台，为每位成员签发最小能力集（`pai_chat_...`）与合理有效期的独立令牌，并视场景配置 `allowed_cidrs`。
