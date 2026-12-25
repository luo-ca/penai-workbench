# PenAI Chat — AI 自动化渗透测试系统工作台

[English](./README.md) | 简体中文

![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)
![Node.js >=22](https://img.shields.io/badge/Node.js-%3E%3D22-339933.svg)
![React 18](https://img.shields.io/badge/React-18-61DAFB.svg)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6.svg)
![OpenAPI 3.1](https://img.shields.io/badge/Protocol-OpenAPI%203.1-6BA539.svg)

**PenAI** 是一套面向企业级真实安全工程的**多 Agent 协同 AI 自动化渗透测试与持续攻击面管理系统**；**PenAI Chat** 是其开源独立作战工作台与移动端门户（`/mobile`），采用 **React 18 SPA + 零第三方运行时依赖的 Node.js/TypeScript 无状态 BFF 网关**架构。

通过 PenAI Chat，安全工程师可以用自然语言一键驱动端到端自动化渗透测试，实时观摩多 Agent 协同侦察、漏洞挖掘、因果攻击链推演与确定性验证闭环，审计全量受管网络流量，沉淀并扩展实战 Skill 与 MCP 工具生态，并通过 5 大 IM 平台在手机端随时随地掌控进度与审批高危操作。

![PenAI 对话式 AI 自动化渗透工作台](./docs/images/01-ai-pentest-copilot-workspace.png)

> [!CAUTION]
> **合法使用声明**：PenAI 系统仅限用于**经过明确书面授权**的安全测试、渗透评估、SRC/漏洞研究与安全教学。严禁将本系统用于任何未授权的网络探测或攻击行为，使用者须对自身操作承担全部法律责任。

> [!IMPORTANT]
> **与 `PenAI Core` 的架构边界及运行依赖说明**：
> - `PenAI Chat` **仅包含**面向安全工程师与项目管理员的独立作战前端 SPA 与无状态 BFF 代理网关（`AGPL-3.0-only`），**不包含**自动化渗透执行引擎、数据库、安全工具链或平台管理控制台。
> - **本仓库无法脱离后端独立执行渗透任务。** 必须连接一个正在运行的 **`PenAI Core`** 执行引擎（或任何完整实现开放协议 [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json) 的兼容后端），并使用上游签发的访问令牌（`pai_chat_...`）完成连接认证后方可使用。

---

## AI 自动化渗透核心能力

PenAI 将大模型的语义推理能力与确定性安全工具链深度融合，构建从“自然语言意图下发”到“证据闭合交付”的完整自动化渗透闭环：

| 能力域 | 核心特性 |
| :--- | :--- |
| **自然语言编排与多 Agent 协同** | `CopilotAgent` 负责多轮自然语言需求理解与任务编排；`ReconAgent` 承担广度侦察与基线情报门；`PentestReActAgent` 承担 Web/API 漏洞挖掘、利用链构造、源码审计、Pwn/Reverse 与内网横移；`GraphReasonAgent` 与 `CampaignReasonAgent` 负责全局因果与跨资产推演；`ReportAgent` 负责结构化报告归档。支持任务运行中实时排队或立即注入人工补充指令。 |
| **端到端攻击路径推演与目标闭环** | 自动将离散脆弱点按能力传递（如凭据泄露 → 认证绕过 → 源码/敏感数据读取 → 终局目标达成）串联为可视化因果攻击拓扑（`目标链路`），清晰展示突破阶段、前置依赖、失效路径与终局 Evidence 闭合状态。 |
| **确定性漏洞验证门（拒绝 AI 幻觉）** | 依托独立确定性验证执行器（HTTP 重放、成对差分、多步序列、浏览器 MCP、进程验证）与证据审校机制，严格区分 **“安全影响已证明”** 与 **“待证明”**，确保每条可交付漏洞均具备真实、可复现的受管证据支撑。 |
| **全量受管流量审计与可观测性** | 自动化测试过程中产生的全部 HTTP 报文与 TCP 连接均受管留存，支持按 Host、协议、方法、状态码与内容多维检索、查看完整报文及导入 HAR/Burp；同步提供 Agent 班次记录、意图队列、决策回放以及 Token（输入/输出/缓存命中/推理输出）精细统计。 |
| **证据驱动的专业渗透报告一键交付** | 基于已证实案例自动编制多阶段评估报告（评估概览、渗透过程、漏洞详情、整改计划、范围与证据），严守已有证据边界不夸大风险，支持整篇预览、摘要编辑与多格式导出。 |
| **实战 Skill 库与 MCP 工具生态** | 内置覆盖 `web-injection`、`ssrf-rce`、`jwt-oauth-abuse`、`internal-network-pivot`、`credential-bruteforce`、`client-side`、`business-logic`、`api-protocol`、`access-control-idor` 等领域的实战 Skill（支持 AI 生成与导入），并内置 Chrome DevTools 浏览器 MCP 与自定义 MCP Server 注册及调用审计。 |
| **全渠道 IM 手机控制与高危审批** | 原生接入**企业微信、微信、飞书、QQ、钉钉** 5 大 IM 机器人与 `/mobile` 移动端 H5，随时接收漏洞发现、进度与报告推送，并在聊天窗口直接完成 Copilot 追问与高危操作审批。 |
| **项目化授权作业与持续监测** | 支持项目级授权范围管理、版本化工作表单与多轮次持续渗透推进，配合上游 `PenAI Core` 承接 SRC 资产情报、周期性监测、N-day 专项排查及内网隧道与资产图谱视图。 |

---

## 实战界面与能力展示

### 1. 端到端攻击路径与因果拓扑图（目标链路）
自动追踪从入口探测到终局目标达成的完整因果链路，以多阶段突破节点与能力传递连线直观呈现攻击是如何一步步闭合的，并支持切换“因果拓扑图”与“复盘故事线”。

![端到端攻击路径与因果拓扑图](./docs/images/02-attack-path-causal-graph.png)

### 2. 确定性漏洞验证与安全案例管理（发现与漏洞）
对自动化挖掘出的每项脆弱点进行严重度分级、目标路径关联统计与证明状态收敛，清晰呈现“安全影响已证明”的确定性案例与漏洞类型标签，并支持切换 `发现 DAG` 全局视图。

![确定性漏洞验证与安全案例管理](./docs/images/03-verified-vulnerabilities.png)

### 3. 自动化安全评估报告与交付（渗透报告）
任务达成或阶段性收口后自动生成多阶段安全评估报告，涵盖评估概览、渗透过程、漏洞详情、整改计划与范围证据，严格依据实证结论输出核心摘要并支持在线阅读与一键导出。

![自动化安全评估报告与交付](./docs/images/04-security-assessment-report.png)

### 4. 全量受管网络流量审计（网络流量）
完整记录自动化渗透期间的所有 HTTP 报文与 TCP 连接，支持关键词/Host/协议/方法/状态码组合筛选、单条报文深度查看，以及外部 HAR / Burp 流量导入协同分析。

![全量受管网络流量审计](./docs/images/05-managed-network-traffic.png)

### 5. 多 Agent 协同执行过程与决策回放（执行过程）
透明呈现 `ReconAgent`、`PentestReActAgent`、`ReportAgent` 等多个智能体的并发班次记录、来源意图、驻留节点与执行产出，并支持查看`意图队列`与`决策回放`。

![多 Agent 协同执行过程与决策回放](./docs/images/06-multi-agent-execution.png)

### 6. 任务概览与运行可观测性（任务概览）
集中展示本轮执行目标、任务状态、关联发现、待派发意图、活跃 Agent 数量与精细化 Token 消耗统计（输入、输出、缓存命中、推理输出及调用次数）。

![任务概览与运行可观测性](./docs/images/07-task-overview-metrics.png)

### 7. 实战渗透 Skill 能力库（Skill 库）
将高频渗透经验沉淀为结构化、版本化的可复用实战 Skill，覆盖 Web 注入、SSRF/RCE、JWT/OAuth、内网穿透横移、凭据爆破、客户端漏洞、业务逻辑、API 协议与越权/IDOR，支持状态管理、一键 AI 生成与导入。

![实战渗透 Skill 能力库](./docs/images/08-combat-skill-library.png)

### 8. MCP 工具服务控制台（MCP 服务）
系统内置 Chrome DevTools 浏览器 MCP（提供 29 个可用浏览器自动化与调试工具），同时支持注册第三方或自研 MCP Server、执行连接测试、查看活跃 Sessions 与工具调用审计。

![MCP 工具服务控制台](./docs/images/09-mcp-service-console.png)

### 9. 全渠道 IM 手机控制与移动审批（手机控制）
支持绑定个人账号下的企业微信、微信、飞书、QQ、钉钉机器人；审批高危操作、切换会话、接收漏洞与报告通知及对 Copilot 发起追问，均可在手机聊天框内直接完成。

![全渠道 IM 手机控制与移动审批](./docs/images/10-omnichannel-im-mobile-control.png)

---

## 工作台工程特性

除了面向实战的 AI 自动化渗透交互体验，`PenAI Chat` 在工程与安全隔离上同样遵循最小特权原则：

- **零特权、无状态**：不依赖 PostgreSQL、沙箱或任何安全扫描工具链；容器以非 root 用户 `node`、只读根文件系统（`read_only: true`）及 `cap_drop: ALL` 运行。
- **网关零第三方运行时依赖**：BFF 网关仅使用 Node.js 22 标准库（`node:http`、`node:https`、`node:crypto`、`node:fs`）构建，极大收敛供应链风险面。
- **双认证模式**：支持 `multi_user`（团队部署，每位成员输入专属 `pai_chat_...` 令牌接入）与 `single_token`（个人或专用部署，通过 `PENAI_USER_TOKEN` 自动连接）。
- **纵深 BFF 安全隔离**：使用 `AES-256-GCM` 密封 `HttpOnly` Cookie 保护令牌、强制双提交 CSRF 与同源校验、锁定单一上游防 SSRF，并以显式路由白名单/黑名单阻断非工作台接口。
- **开放协议解耦**：严格基于 [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json) 的 HTTP/SSE 契约与上游通信。

---

## 架构与认证流程

### 系统边界

```mermaid
flowchart LR
    U["桌面端浏览器 (/workbench, /projects) & 移动端 H5 (/mobile)"]
    subgraph GW["PenAI Chat BFF 网关 (Node 22 · :3000)"]
        SPA["静态 SPA 托管 (gateway/public)"]
        AUTH["Cookie 密封 (AES-256-GCM) & 双提交 CSRF"]
        ACL["严格 API 白名单 / 黑名单 & 路径穿越拦截"]
        PROXY["单一上游 HTTP/SSE 流式代理"]
    end
    UP["上游 PenAI Core 或兼容 OpenAPI 后端 (PENAI_UPSTREAM_URL)"]

    U -->|"HTTPS / Cookie + x-csrf-token"| SPA
    U -->|"POST /chat-auth/connect & /api/*"| AUTH
    AUTH --> ACL --> PROXY
    PROXY -->|"Authorization: Bearer pai_chat_..."| UP
```

### 令牌握手与请求转发时序（`multi_user`）

```mermaid
sequenceDiagram
    participant B as "浏览器 (React SPA)"
    participant G as "BFF 网关 (:3000)"
    participant U as "上游 PenAI Core"

    B->>G: POST /chat-auth/connect (JSON token)
    G->>U: GET /api/chat/v1/auth/introspect (Bearer token)
    U-->>G: 200 OK (用户身份与权限能力)
    G-->>B: 200 OK + Set-Cookie (penai_chat_session [HttpOnly], penai_chat_csrf)

    B->>G: GET/POST /api/* (Cookie + x-csrf-token)
    G->>G: 校验同源、CSRF 对、路由白名单并解密令牌
    G->>U: 透传请求并注入 Authorization: Bearer token
    U-->>G: JSON 或 SSE 事件流响应
    G-->>B: 流式返回 (上游 401 时自动清理会话 Cookie)
```

---

## 功能与页面路由一览

| 路由 | 页面与核心能力 |
| :--- | :--- |
| `/connect` | PenAI Chat 访问令牌连接页（支持登录后按 `returnTo` 回跳） |
| `/chat` | AI Copilot 工作区，提供多轮自然语言需求编排、实时过程追踪与成果入口 |
| `/chat/conversations/:conversationId` | 指定 Copilot 对话会话、私人附件管理与工作快照 |
| `/chat/results` | 授权项目与任务的结构化成果阅读面板 |
| `/projects`、`/projects/:id` | 项目工作区：创建与版本化管理工作表单、查看授权范围与成果交付 |
| `/chat/execution-runs/:id` | 任务执行详情（只读视图，含目标链路、发现与漏洞、流量、执行过程与报告） |
| `/reports/:taskId` | 结构化评估报告阅读器与导出下载 |
| `/vulnerabilities/:id` | 安全漏洞案例详情与确定性证据视图 |
| `/operation-approvals` | 本人及管理范围内高危操作审批中心 |
| `/chat/skills`（`/skills`） | 浏览、生成、导入与管理授权实战 Agent Skill |
| `/chat/mcp`（`/mcp`） | 管理与审计项目绑定的 MCP 服务及可用工具快照 |
| `/mobile` | 适配手机浏览器与 IM 消息卡片跳转的轻量移动端 H5 门户 |

---

## 安全与隔离模型

网关（`gateway/src/server.ts`、`gateway/src/allowlist.ts`、`gateway/src/crypto.ts`、`gateway/src/proxy.ts`）在应用层实施六道安全边界：

1. **会话 Cookie 加密密封（`AES-256-GCM`）**：使用 `CHAT_SESSION_SECRET` 对访问令牌做认证加密后存入 `penai_chat_session`（`HttpOnly`、`SameSite=Lax`、7 天有效期），前端 JavaScript 无法读取令牌明文；上游返回 `401` 时网关自动清理会话 Cookie。
2. **同源与双提交 CSRF 防护**：所有非 `GET`/`HEAD`/`OPTIONS` 浏览器写请求必须通过 `Origin` / `Sec-Fetch-Site` 同源校验，且请求头 `x-csrf-token` 须与 `penai_chat_csrf` Cookie 常量时间比对一致。
3. **严格 API 路由白名单与黑名单隔离**：
   - 转发前优先拦截 `..`、`\` 路径穿越与非法编码。
   - **仅放行 13 个工作台前缀**：`/api/chat/v1`、`/api/copilot`、`/api/operation-approvals`、`/api/interventions`、`/api/skills`、`/api/mcp`、`/api/tasks`、`/api/projects`、`/api/vulnerabilities`、`/api/security-cases`、`/api/attack-graph`、`/api/im`、`/api/src-operations`。
   - **显式阻断 20 个管理/敏感前缀与正则模式**：拒绝 `/api/admin`、`/api/copilot/admin`、`/api/system`、`/api/proxy-pool`、`/api/dashboard`、`/api/metrics`、`/api/im/settings`、`/api/auth`、`/api/operation-approvals/settings`、`/api/bounty-programs`、`/api/pentest-engagements`、`/api/execution-runs`、`/api/assets`、`/api/asset-intelligence`、`/api/experiments`、`/api/credentials`、`/api/report-exports`、`/api/runtime-capabilities`、`/api/nday`、`/api/vuln-watches`，以及 `/api/projects/*/assets|asset-intelligence|credentials` 和 `/api/tasks/*/raw-log`。
4. **单一上游锁定防 SSRF**：`PENAI_UPSTREAM_URL` 仅接受不含路径、凭据、查询参数与锚点的 `http:`/`https:` 原点，彻底禁止前端动态切换后端集群。
5. **连接防爆破限流**：`POST /chat-auth/connect` 按客户端 IP 统计 `401`/`403` 失败次数（60 秒窗口内累计 20 次触发 60 秒 `429` 锁定并返回 `Retry-After`）；仅当直连来源命中 `CHAT_TRUSTED_PROXIES` 时才从右向左解析 `X-Forwarded-For`。
6. **安全响应头与非特权容器**：强制下发 `Content-Security-Policy`、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`，并在 `/api/` 与 `/chat-auth/` 下发 `Cache-Control: no-store`。

---

## 快速开始

### 前置条件

- 一个可连通的上游 **`PenAI Core`** 服务（或实现 `chat-api-v1` 协议的兼容后端）
- 由上游管理员签发的工作台访问令牌（`pai_chat_...`）
- **Docker**（推荐）或 **Node.js ≥ 22**

### 方式一：Docker Compose 一键部署（推荐）

```bash
cp .env.example .env

# 生成 32 字节高熵会话密钥并填入 .env，同时配置 PENAI_UPSTREAM_URL
openssl rand -hex 32

docker compose up -d --build
```

验证网关健康状态：

```bash
curl -fsS http://127.0.0.1:3000/health
```

浏览器访问 `http://<workbench-host>:3000`，输入访问令牌即可连接。

### 方式二：本地源码构建与运行（Node.js ≥ 22）

```bash
npm ci
npm test
npm run build

export CHAT_SESSION_SECRET="$(openssl rand -hex 32)"
export PENAI_UPSTREAM_URL=http://127.0.0.1:8000
npm start
```

### 本地热更新开发

在两个终端中分别启动 BFF 网关与 Vite 开发服务器：

```bash
# 终端 1：启动 BFF 网关 (:3000)
export PENAI_UPSTREAM_URL=http://127.0.0.1:8000
export CHAT_SESSION_SECRET="$(openssl rand -hex 32)"
npm run dev:gateway

# 终端 2：启动 Vite 前端开发服务器 (:5174，自动代理 /api 与 /chat-auth 到 :3000)
npm run dev:web
```

---

## 配置参考

| 环境变量 | 默认值 | 是否必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `PENAI_UPSTREAM_URL` | `http://127.0.0.1:8000` | 是 | 上游服务原点（仅允许 `http://` 或 `https://`，不能含路径/查询串/凭据） |
| `CHAT_HOST` | `0.0.0.0` | 否 | 网关监听地址 |
| `CHAT_PORT` | `3000` | 否 | 网关监听端口 |
| `CHAT_PUBLISHED_PORT` | `3000` | 否 | `docker-compose.yml` 宿主机映射端口 |
| `CHAT_AUTH_MODE` | `multi_user` | 否 | 认证模式：`multi_user`（成员令牌登录）或 `single_token`（固定令牌） |
| `PENAI_USER_TOKEN` | 空 | `single_token` 必填 | 当 `CHAT_AUTH_MODE=single_token` 时使用的固定 Bearer 令牌 |
| `CHAT_SESSION_SECRET` | 临时随机串 | 强烈建议 | 32+ 字节密钥，用于 `AES-256-GCM` 密封 Cookie（未配置时重启后旧会话失效） |
| `CHAT_COOKIE_SECURE` | `false` | 生产 HTTPS 必填 | 通过 HTTPS 对外提供服务时设为 `true` |
| `CHAT_TRUSTED_PROXIES` | 空 | 反代后部署 | 逗号分隔的前置反向代理 IP/CIDR 白名单，用于可信提取 `X-Forwarded-For` |
| `CHAT_STATIC_DIR` | `gateway/public` | 否 | 前端静态资源托管目录 |
| `CHAT_DEV_GATEWAY_URL` | `http://127.0.0.1:3000` | 否 | 仅 `npm run dev:web` 开发模式下 Vite 代理使用的网关地址 |

---

## 生产安全加固与反向代理

在公网或多人共享网络通过反向代理（Nginx、Caddy 或云负载均衡）对外提供 **PenAI Chat** 时，请遵循以下基线：

1. **全链路 HTTPS 与 Cookie 保护**：
   - 在前置反代终结 TLS，并将 `CHAT_COOKIE_SECURE` 设为 `true`；
   - 使用 `openssl rand -hex 32` 生成固定高熵 `CHAT_SESSION_SECRET`，多实例部署需共享同一密钥。
2. **关闭流式接口响应缓冲**：
   - 务必关闭代理缓冲，以确保 AI Copilot 的 SSE 流式输出实时推送到浏览器：
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_buffering off;
       proxy_cache off;
       proxy_read_timeout 3600s;
   }
   ```
3. **精确收窄可信代理列表**：
   - 将 `CHAT_TRUSTED_PROXIES` 仅设置为前置反代的固定 IP / CIDR（如 `127.0.0.1` 或 `10.0.0.10/32`），切勿设为 `0.0.0.0/0`；留空时将忽略入站 `X-Forwarded-For`，防止客户端 IP 伪造。
4. **保持非特权只读容器基线**：
   - 保留 [docker-compose.yml](./docker-compose.yml) 中的 `read_only: true`、`cap_drop: [ALL]` 与 `no-new-privileges:true`。

---

## 开放接入协议与自定义后端集成

`PenAI Chat` 与上游后端之间的完整 HTTP/SSE 协议规范定义于 [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json)（**OpenAPI 3.1.0**，`v1.0.0`，共 181 个接口路径）。任何完整实现该协议的后端服务均可接入本工作台。

### 上游必须实现的握手接口

- `GET /api/chat/v1/health`：上游健康状态探针。
- `GET /api/chat/v1/auth/introspect`：校验 `Authorization: Bearer <token>`，在 `/chat-auth/connect` 握手阶段返回当前用户身份、角色与权限能力。

### BFF 网关自有接口

| 路径 | 方法 | 用途说明 |
| :--- | :--- | :--- |
| `/health` | `GET` | 网关存活检查与当前 `auth_mode` |
| `/chat-auth/status` | `GET` | 查询当前工作台连接状态并初始化 CSRF Cookie |
| `/chat-auth/connect` | `POST` | 调用上游 introspect 校验令牌并签发密封 Cookie（`multi_user`） |
| `/chat-auth/disconnect` | `POST` | 注销连接并清理会话与 CSRF Cookie（受 CSRF 保护） |
| `/api/*` | `*` | 经路由白名单/黑名单过滤后注入 `Bearer` 令牌并流式转发至上游 |

---

## 目录结构与测试构建

```text
penai-chat/
├── docs/
│   └── images/              # README 产品实战界面截图
├── gateway/
│   ├── src/                 # 无状态 BFF 网关源码（config / allowlist / crypto / proxy / server）
│   ├── public/              # 前端 SPA 构建产物目录
│   └── package.json
├── web/
│   ├── src/                 # React 18 SPA 源码（pages / components / shell / api / hooks / ui）
│   ├── vite.config.ts
│   └── package.json
├── spec/
│   └── chat-api-v1.openapi.json
├── Dockerfile               # 两阶段 Node 22 Alpine 非特权镜像
├── docker-compose.yml       # 零特权只读容器编排
├── .env.example
├── CONTRIBUTING.md
├── SECURITY.md
├── LICENSE
└── NOTICE
```

运行全量测试（Gateway + Web 的 Vitest 套件）与生产构建：

```bash
npm test
npm run build
```

---

## 贡献、安全披露与开源协议

- **参与贡献**：开发环境约定与安全开发红线请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- **安全漏洞披露**：请遵循 [SECURITY.md](./SECURITY.md) 私密反馈，切勿在公开 Issue 中暴露访问令牌、会话密钥或真实业务资产信息。
- **开源协议**：本仓库基于 **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** 开源，详见 [LICENSE](./LICENSE) 与 [NOTICE](./NOTICE)。
  - 依据 `AGPL-3.0-only` 第 13 条，任何对本工作台源码的修改若通过网络向用户提供服务，均须向用户提供完整对应源码。
  - `AGPL-3.0-only` 仅适用于本 `PenAI Chat` 仓库本身，**不包含**闭源的 `PenAI Core` 服务端、管理控制台与自动化安全检测引擎，也不授予任何商标权。
