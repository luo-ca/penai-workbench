# PenAI Chat — AI Automated Penetration Testing System Workbench

English | [简体中文](./README.zh-CN.md)

![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)
![Node.js >=22](https://img.shields.io/badge/Node.js-%3E%3D22-339933.svg)
![React 18](https://img.shields.io/badge/React-18-61DAFB.svg)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6.svg)
![OpenAPI 3.1](https://img.shields.io/badge/Protocol-OpenAPI%203.1-6BA539.svg)

**PenAI** is an enterprise-grade **multi-agent collaborative AI automated penetration testing and continuous attack-surface management system**; **PenAI Chat** is its open-source standalone operator workbench and mobile portal (`/mobile`), built as a **React 18 SPA + zero-dependency stateless Node.js/TypeScript BFF gateway**.

Through PenAI Chat, security engineers can launch end-to-end automated penetration tests in natural language, observe multi-agent reconnaissance, vulnerability discovery, causal attack-path chaining, and deterministic verification in real time, audit all managed network traffic, extend combat Skills and MCP tool integrations, and stay in control via 5 major IM platforms for progress tracking and high-risk approvals.

![PenAI Conversational AI Automated Penetration Testing Workbench](./docs/images/01-ai-pentest-copilot-workspace.png)

> [!CAUTION]
> **Authorized Use Only**: PenAI is strictly intended for **explicitly authorized** security testing, penetration assessments, SRC/vulnerability research, and security education. Unauthorized probing or attacks against any target are strictly prohibited; operators bear full legal responsibility for their actions.

> [!IMPORTANT]
> **Relationship with `PenAI Core` & Runtime Dependency**:
> - `PenAI Chat` contains **only** the standalone user-facing Web SPA and stateless BFF proxy gateway (`AGPL-3.0-only`). It does **not** include the autonomous penetration-testing execution engine, database, security toolchain, or admin console.
> - **This repository cannot execute security workflows standalone.** It depends on a running upstream **`PenAI Core`** instance — or any compatible backend fully implementing the open [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json) protocol — together with a user access token (`pai_chat_...`) issued by that upstream service.

---

## Core AI Penetration Testing Capabilities

PenAI combines LLM semantic reasoning with deterministic security toolchains to form a complete automated penetration-testing loop from natural-language intent to evidence-backed delivery:

| Capability Domain | Key Features |
| :--- | :--- |
| **Natural-Language Orchestration & Multi-Agent Collaboration** | `CopilotAgent` handles multi-turn natural-language intent orchestration; `ReconAgent` runs breadth reconnaissance and baseline intelligence gates; `PentestReActAgent` performs Web/API vulnerability discovery, exploit chaining, source auditing, Pwn/Reverse, and lateral movement; `GraphReasonAgent` and `CampaignReasonAgent` drive global causal and cross-asset reasoning; `ReportAgent` compiles structured assessment reports. Operators can queue or inject live guidance mid-run. |
| **End-to-End Attack Path Reasoning & Goal Closure** | Automatically chains discrete findings via causal capability transfer (e.g., credential leak → auth bypass → source/protected data read → final objective) into an interactive causal attack topology (`Target Chain`), highlighting breakthrough stages, prerequisites, failed paths, and closed terminal Evidence. |
| **Deterministic Verification Gate (Zero AI Hallucinations)** | Independent deterministic executors (HTTP replay, paired differential checks, multi-step sequences, browser MCP, process verification) paired with evidence review strictly separate **"Security Impact Proven"** from **"Pending Verification"**, ensuring every deliverable finding is backed by reproducible managed evidence. |
| **Full Managed Traffic Audit & Deep Observability** | Captures every HTTP message and TCP connection generated during automated testing with multi-dimensional filtering (Host, protocol, method, status, content), full payload inspection, and HAR/Burp import; also exposes Agent shift logs, intent queues, decision replay, and granular Token accounting (input, output, cache hit, reasoning output). |
| **Evidence-Driven Assessment Reports** | Automatically compiles multi-stage assessment reports (Overview, Pentest Process, Vulnerability Details, Remediation Plan, Scope & Evidence) from proven cases without exaggerating unverified impact, supporting inline reading, summary editing, and one-click export. |
| **Combat Skill Library & MCP Tool Ecosystem** | Ships reusable, versioned combat Skills across `web-injection`, `ssrf-rce`, `jwt-oauth-abuse`, `internal-network-pivot`, `credential-bruteforce`, `client-side`, `business-logic`, `api-protocol`, and `access-control-idor` (with AI generation and import), plus built-in Chrome DevTools browser MCP and custom MCP Server registration and call auditing. |
| **Omnichannel IM Mobile Control & Approvals** | Native bot integrations for **WeCom, WeChat, Lark/Feishu, QQ, and DingTalk** alongside the `/mobile` H5 portal let operators receive vulnerability, progress, and report notifications, follow up with Copilot, and approve high-risk operations right from chat. |
| **Project-Based Operations & Continuous Monitoring** | Supports project-level authorized scope management, versioned work specifications, and multi-round assessments, working with `PenAI Core` for SRC asset intelligence, continuous monitoring, N-day sweeps, and internal tunnel/asset views. |

---

## Product Showcase

### 1. End-to-End Attack Path & Causal Graph (`Target Chain`)
Automatically traces the full causal path from initial entry probing to final objective achievement, visualizing multi-stage breakthroughs and capability transfers with switchable Causal Topology and Replay Storyline views.

![End-to-End Attack Path and Causal Graph](./docs/images/02-attack-path-causal-graph.png)

### 2. Deterministic Vulnerability Verification (`Findings & Vulnerabilities`)
Categorizes discovered weaknesses by severity, target-path association, and verification state, surfacing deterministically proven security cases with vulnerability-type tags and a switchable `Findings DAG` view.

![Deterministic Vulnerability Verification and Security Cases](./docs/images/03-verified-vulnerabilities.png)

### 3. Automated Security Assessment Report (`Pentest Report`)
Generates structured multi-stage reports upon objective completion, covering executive overview, attack process, vulnerability details, remediation plan, and scope/evidence with inline review and one-click export.

![Automated Security Assessment Report](./docs/images/04-security-assessment-report.png)

### 4. Managed Network Traffic Audit (`Network Traffic`)
Records all HTTP messages and TCP connections captured during automated testing with multi-criteria filtering, raw payload inspection, and HAR/Burp import for collaborative analysis.

![Managed Network Traffic Audit](./docs/images/05-managed-network-traffic.png)

### 5. Multi-Agent Execution & Decision Replay (`Execution Process`)
Displays shift-level execution records across `ReconAgent`, `PentestReActAgent`, and `ReportAgent` with originating intents, resident nodes, outputs, plus `Intent Queue` and `Decision Replay` tabs.

![Multi-Agent Execution and Decision Replay](./docs/images/06-multi-agent-execution.png)

### 6. Task Overview & Runtime Observability (`Task Overview`)
Centralizes execution objective, status, linked findings, queued intents, active Agents, and detailed Token metrics (input, output, cache hit, reasoning output, and call counts).

![Task Overview and Runtime Observability](./docs/images/07-task-overview-metrics.png)

### 7. Combat Penetration Skill Library (`Skill Library`)
Codifies proven penetration methodologies into reusable, versioned Skills covering Web injection, SSRF/RCE, JWT/OAuth, internal pivoting, credential bruteforcing, client-side flaws, business logic, API protocols, and access control/IDOR, with AI generation and import support.

![Combat Penetration Skill Library](./docs/images/08-combat-skill-library.png)

### 8. MCP Service Console (`MCP Services`)
Includes a built-in Chrome DevTools browser MCP server (exposing 29 browser automation and inspection tools) while supporting custom MCP Server registration, connectivity testing, active session tracking, and invocation auditing.

![MCP Service Console](./docs/images/09-mcp-service-console.png)

### 9. Omnichannel IM Mobile Control & Approvals (`Mobile Control`)
Bind personal bots across WeCom, WeChat, Lark/Feishu, QQ, and DingTalk to receive real-time alerts, ask Copilot follow-up questions, switch conversations, and approve high-risk operations directly from your phone.

![Omnichannel IM Mobile Control and Approvals](./docs/images/10-omnichannel-im-mobile-control.png)

---

## Workbench Engineering Highlights

Alongside its interactive AI penetration-testing workflows, **PenAI Chat** adheres to strict least-privilege engineering and isolation defaults:

- **Unprivileged & Stateless**: No database, no scanning binaries, and no sandbox privileges. The container runs as non-root `node` with a read-only root filesystem and `cap_drop: ALL`.
- **Zero Third-Party Runtime Dependencies in the Gateway**: Built solely on Node.js 22 standard library APIs (`node:http`, `node:https`, `node:crypto`, `node:fs`), minimizing supply-chain surface.
- **Dual Authentication Modes**: Supports `multi_user` (team deployments where each member connects with their own `pai_chat_...` token) and `single_token` (personal or dedicated deployments bound to `PENAI_USER_TOKEN`).
- **Defense-in-Depth BFF Isolation**: Encrypts upstream tokens in `AES-256-GCM` `HttpOnly` cookies, enforces double-submit CSRF and same-origin checks, locks a single upstream origin, and restricts API forwarding with an explicit allowlist/denylist.
- **Open Protocol Decoupling**: Communicates strictly over HTTP/SSE against [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json).

---

## Architecture & Authentication Flow

### System Boundary

```mermaid
flowchart LR
    U["Browser Desktop (/workbench, /projects) & Mobile H5 (/mobile)"]
    subgraph GW["PenAI Chat BFF Gateway (Node 22 · :3000)"]
        SPA["Static SPA Hosting (gateway/public)"]
        AUTH["Cookie Sealing (AES-256-GCM) & Double-Submit CSRF"]
        ACL["Strict API Allowlist / Denylist & Path-Traversal Guard"]
        PROXY["Single-Origin HTTP/SSE Streaming Proxy"]
    end
    UP["Upstream PenAI Core or OpenAPI-Compatible Backend (PENAI_UPSTREAM_URL)"]

    U -->|"HTTPS / Cookie + x-csrf-token"| SPA
    U -->|"POST /chat-auth/connect & /api/*"| AUTH
    AUTH --> ACL --> PROXY
    PROXY -->|"Authorization: Bearer pai_chat_..."| UP
```

### Token Handshake & Request Forwarding (`multi_user`)

```mermaid
sequenceDiagram
    participant B as "Browser (React SPA)"
    participant G as "BFF Gateway (:3000)"
    participant U as "Upstream PenAI Core"

    B->>G: POST /chat-auth/connect (JSON token)
    G->>U: GET /api/chat/v1/auth/introspect (Bearer token)
    U-->>G: 200 OK (user profile & capabilities)
    G-->>B: 200 OK + Set-Cookie (penai_chat_session [HttpOnly], penai_chat_csrf)

    B->>G: GET/POST /api/* (Cookie + x-csrf-token)
    G->>G: Verify same-origin, CSRF pair, allowlist, decrypt token
    G->>U: Forward request with Authorization: Bearer token
    U-->>G: JSON or SSE event stream
    G-->>B: Stream response (auto-clears cookies on upstream 401)
```

---

## Features & Route Map

| Route | View / Capability |
| :--- | :--- |
| `/connect` | Token connection page supporting `returnTo` redirect after handshake |
| `/chat` | AI Copilot workspace with multi-turn intent orchestration, live progress tracking, and quick access to results |
| `/chat/conversations/:conversationId` | Specific Copilot conversation session, private attachments, and work snapshots |
| `/chat/results` | Structured results view for authorized projects and tasks |
| `/projects`, `/projects/:id` | Project workspace: create/version works, review authorized scope, and inspect deliverables |
| `/chat/execution-runs/:id` | Read-only task execution detail view (Target Chain, Findings, Traffic, Execution Process, and Report) |
| `/reports/:taskId` | Structured assessment report reader and document download |
| `/vulnerabilities/:id` | Security case detail and deterministic evidence view |
| `/operation-approvals` | Approval queue for high-risk operations within the user's scope |
| `/chat/skills` (`/skills`) | Browse, generate, import, and manage authorized combat Agent Skills |
| `/chat/mcp` (`/mcp`) | Manage and audit project-bound MCP services and available tool snapshots |
| `/mobile` | Lightweight mobile H5 portal tailored for mobile browsers and IM card links |

---

## Security & Isolation Model

The gateway (`gateway/src/server.ts`, `gateway/src/allowlist.ts`, `gateway/src/crypto.ts`, `gateway/src/proxy.ts`) enforces six layered controls:

1. **Sealed `HttpOnly` Session Cookies (`AES-256-GCM`)**: User tokens are authenticated-encrypted with `CHAT_SESSION_SECRET` and stored in `penai_chat_session` (`HttpOnly`, `SameSite=Lax`, 7-day TTL). Browser JavaScript never reads the raw token; any upstream `401` response automatically clears session cookies.
2. **Same-Origin & Double-Submit CSRF Protection**: Non-`GET`/`HEAD`/`OPTIONS` browser requests must satisfy `Origin` / `Sec-Fetch-Site` same-origin checks and present a matching `x-csrf-token` header against the `penai_chat_csrf` cookie (verified in constant time).
3. **Strict API Route Allowlist & Denylist**:
   - Rejects path-traversal sequences (`..`, `\`) and invalid URL encodings before routing.
   - **Allowed prefixes (13)**: `/api/chat/v1`, `/api/copilot`, `/api/operation-approvals`, `/api/interventions`, `/api/skills`, `/api/mcp`, `/api/tasks`, `/api/projects`, `/api/vulnerabilities`, `/api/security-cases`, `/api/attack-graph`, `/api/im`, `/api/src-operations`.
   - **Explicitly denied prefixes (20) & patterns**: Blocks admin, system, authentication, credential, asset-inventory, and raw-log endpoints including `/api/admin`, `/api/copilot/admin`, `/api/system`, `/api/proxy-pool`, `/api/dashboard`, `/api/metrics`, `/api/im/settings`, `/api/auth`, `/api/operation-approvals/settings`, `/api/bounty-programs`, `/api/pentest-engagements`, `/api/execution-runs`, `/api/assets`, `/api/asset-intelligence`, `/api/experiments`, `/api/credentials`, `/api/report-exports`, `/api/runtime-capabilities`, `/api/nday`, `/api/vuln-watches`, plus `/api/projects/*/assets|asset-intelligence|credentials` and `/api/tasks/*/raw-log`.
4. **Single-Upstream Origin Lock (SSRF Prevention)**: `PENAI_UPSTREAM_URL` accepts only an `http:` or `https:` origin without path, credentials, query, or hash; clients cannot override the upstream target.
5. **Brute-Force Rate Limiting**: `POST /chat-auth/connect` tracks `401`/`403` failures per client IP (20 failures within 60 seconds triggers a 60-second `429` lockout with `Retry-After`). Client IP is parsed right-to-left from `X-Forwarded-For` only when the direct peer matches `CHAT_TRUSTED_PROXIES`.
6. **Security Headers & Non-Privileged Runtime**: Sets strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on API/auth paths.

---

## Quick Start

### Prerequisites

- A reachable upstream **`PenAI Core`** service (or an OpenAPI-compatible backend implementing `chat-api-v1`)
- A valid workbench access token (`pai_chat_...`) issued by your upstream administrator
- **Docker** (recommended) or **Node.js ≥ 22**

### Option 1: Docker Compose (Recommended)

```bash
cp .env.example .env

# Generate a persistent 32-byte hex session secret and set PENAI_UPSTREAM_URL in .env
openssl rand -hex 32

docker compose up -d --build
```

Verify the gateway is healthy:

```bash
curl -fsS http://127.0.0.1:3000/health
```

Open `http://<workbench-host>:3000` in your browser and connect with your `pai_chat_...` token.

### Option 2: Local Build & Run (Node.js ≥ 22)

```bash
npm ci
npm test
npm run build

export CHAT_SESSION_SECRET="$(openssl rand -hex 32)"
export PENAI_UPSTREAM_URL=http://127.0.0.1:8000
npm start
```

### Local Development (Hot Reload)

Run the BFF gateway and Vite dev server in two terminals:

```bash
# Terminal 1: BFF gateway (:3000)
export PENAI_UPSTREAM_URL=http://127.0.0.1:8000
export CHAT_SESSION_SECRET="$(openssl rand -hex 32)"
npm run dev:gateway

# Terminal 2: Vite SPA dev server (:5174, proxies /api and /chat-auth to :3000)
npm run dev:web
```

---

## Configuration Reference

| Variable | Default | Required | Description |
| :--- | :--- | :--- | :--- |
| `PENAI_UPSTREAM_URL` | `http://127.0.0.1:8000` | Yes | Upstream origin (`http://` or `https://` only, no path/query/credentials) |
| `CHAT_HOST` | `0.0.0.0` | No | Gateway bind host (`0.0.0.0` in Docker) |
| `CHAT_PORT` | `3000` | No | Gateway listen port |
| `CHAT_PUBLISHED_PORT` | `3000` | No | Host port mapped by `docker-compose.yml` |
| `CHAT_AUTH_MODE` | `multi_user` | No | `multi_user` (per-user token login) or `single_token` (fixed token) |
| `PENAI_USER_TOKEN` | Empty | If `single_token` | Static Bearer token used when `CHAT_AUTH_MODE=single_token` |
| `CHAT_SESSION_SECRET` | Ephemeral random | Strongly recommended | 32+ byte secret for `AES-256-GCM` cookie sealing (ephemeral resets on restart) |
| `CHAT_COOKIE_SECURE` | `false` | Production HTTPS | Set to `true` when served over HTTPS |
| `CHAT_TRUSTED_PROXIES` | Empty | Behind proxy | Comma-separated proxy IPs/CIDRs trusted to supply `X-Forwarded-For` |
| `CHAT_STATIC_DIR` | `gateway/public` | No | Directory containing built SPA assets |
| `CHAT_DEV_GATEWAY_URL` | `http://127.0.0.1:3000` | No | Dev-only target used by Vite proxy (`npm run dev:web`) |

---

## Production Hardening & Reverse Proxy

When exposing **PenAI Chat** behind a reverse proxy (Nginx, Caddy, or a cloud load balancer):

1. **Terminate TLS & Protect Cookies**:
   - Serve the workbench strictly over HTTPS and set `CHAT_COOKIE_SECURE=true`.
   - Set a persistent high-entropy `CHAT_SESSION_SECRET` (`openssl rand -hex 32`); share the same secret across replicas if running multiple instances.
2. **Disable Response Buffering for Streaming Endpoints**:
   - Ensure `/api/` disables proxy buffering so AI Copilot SSE streams flush in real time:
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
3. **Restrict Trusted Proxies**:
   - Set `CHAT_TRUSTED_PROXIES` exclusively to the exact IP/CIDR of your reverse proxy (for example `127.0.0.1` or `10.0.0.10/32`). Never use `0.0.0.0/0`; leaving it empty ignores inbound `X-Forwarded-For` headers to prevent IP spoofing.
4. **Keep Container Least-Privilege Defaults**:
   - Retain `read_only: true`, `cap_drop: [ALL]`, and `no-new-privileges:true` from [docker-compose.yml](./docker-compose.yml).

---

## Open Protocol & Custom Upstream Integration

The full contract between `PenAI Chat` and its upstream backend is specified in [spec/chat-api-v1.openapi.json](./spec/chat-api-v1.openapi.json) (**OpenAPI 3.1.0**, `v1.0.0`, 181 endpoint paths). Any backend implementing this protocol can connect to the workbench.

### Required Upstream Handshake Endpoints

- `GET /api/chat/v1/health`: Lightweight upstream health probe.
- `GET /api/chat/v1/auth/introspect`: Validates `Authorization: Bearer <token>` and returns user identity, role, and capabilities during `/chat-auth/connect`.

### BFF Gateway Endpoints

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/health` | `GET` | Gateway liveness & active `auth_mode` |
| `/chat-auth/status` | `GET` | Current connection state and CSRF cookie bootstrap |
| `/chat-auth/connect` | `POST` | Validate token via upstream introspect and issue sealed cookies (`multi_user`) |
| `/chat-auth/disconnect` | `POST` | Clear session & CSRF cookies (CSRF-protected) |
| `/api/*` | `*` | Allowlist-filtered proxy forwarding with `Bearer` injection and SSE support |

---

## Project Structure & Testing

```text
penai-chat/
├── docs/
│   └── images/              # Product UI screenshots referenced in README
├── gateway/
│   ├── src/                 # Stateless BFF gateway (config, allowlist, crypto, proxy, server)
│   ├── public/              # Built SPA static bundle output
│   └── package.json
├── web/
│   ├── src/                 # React 18 SPA (pages, components, shell, api, hooks, ui)
│   ├── vite.config.ts
│   └── package.json
├── spec/
│   └── chat-api-v1.openapi.json
├── Dockerfile               # Two-stage Node 22 Alpine non-root image
├── docker-compose.yml       # Unprivileged read-only compose definition
├── .env.example
├── CONTRIBUTING.md
├── SECURITY.md
├── LICENSE
└── NOTICE
```

Run the full test suite (Gateway + Web Vitest suites) and production build:

```bash
npm test
npm run build
```

---

## Contributing, Security & License

- **Contributing**: See [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines and gateway security invariants.
- **Security**: Please report vulnerabilities privately per [SECURITY.md](./SECURITY.md); never post tokens, secrets, or target details in public issues.
- **License**: Licensed under **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** — see [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
  - Under `AGPL-3.0-only` Section 13, anyone who modifies this workbench and operates it over a network must make the corresponding source code available to users.
  - `AGPL-3.0-only` applies **solely** to this `PenAI Chat` repository. It does **not** cover the closed-source `PenAI Core` backend, admin console, or security execution engine, and grants no trademark rights.
