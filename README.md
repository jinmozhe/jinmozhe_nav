# 拾径导航（单端版）

基于 `Next.js` + `Drizzle ORM` + `SQLite` 构建的个人全栈站点导航与外网账号管理工作台。融合 `pinjie-fullstack-nav` 的公开导航体验、分类登录可见隔离与外网凭据管理，以及 `solo-nav` 的单端全栈与 1Panel 单容器部署架构。

## 核心特性

- **平时公开，按需管理**：首页（`/`）与置顶页（`/top`）默认公开访问，支持分类分组预览、名称与域名包含搜索、标签与分类交叉筛选、站点详情弹窗及独立外链。
- **隐藏入口 `/soman`**：前台无任何管理或登录入口，`/login` 与 `/admin` 默认返回 404；仅访问 `/soman` 可登录并进入多子路由管理后台。
- **分级可见与凭据隔离**：一级分类（支持 20 种内置语义图标）支持“仅管理员登录后可见”，每站点支持多条结构化外网账号与明文密码备注；未登录状态下，服务端绝不下发受限分类、受限图标与账号凭据。
- **独立私密导航页**：独立站点统一存入 SQLite 数据库，默认通过 `/x` 访问并可在管理后台自定义路径后缀或关闭，支持单条维护与 JSON 批量导入，不再维护外部文件。
- **极简运维**：单 Docker 容器（Next.js Standalone）+ 本地 SQLite（WAL 模式），零外部 PostgreSQL 与 Redis 依赖，直接适配 1Panel 编排与反代。

## 技术栈

- **框架与运行时**：Node.js >= 24、Next.js 16（App Router + Standalone）、React 19、TypeScript
- **数据层**：SQLite（`better-sqlite3` WAL 模式）+ `Drizzle ORM` + `Drizzle Kit`
- **认证与安全**：基于 `node:crypto`（scrypt 加盐哈希 + HMAC-SHA256 / 数据库会话 Token + HttpOnly Cookie + SQLite 登录失败限流），无 2FA 负担
- **UI 与图标**：Tailwind CSS v4 + 原生可访问交互组件 + `lucide-react`（拾径导航浅色体系）
- **媒体与抓取**：`sharp`（图标安全校验与 WebP 重编码）+ `parse5`（受控公网 URL 元信息抓取）

## 本地快速启动

```powershell
Copy-Item .env.example .env
pnpm install
pnpm db:migrate
$env:ADMIN_USERNAME="soman"
$env:ADMIN_PASSWORD="请替换为强密码"
pnpm admin:init
pnpm dev
```

访问 `http://127.0.0.1:3000` 查看公开导航首页，访问 `http://127.0.0.1:3000/soman` 进入管理员登录与后台管理控制台。

## 1Panel / Docker 单容器部署

[compose.1panel.yaml](compose.1panel.yaml) 默认将宿主机单一数据目录（`${NAV_DATA_DIR:-./data}`）挂载至容器 `/app/data`，统一存放数据库（`db/`）、图标资源（`uploads/`）与热备快照（`backups/`）。

因容器以非 Root 用户 `nextjs`（UID/GID `1001`）且只读根文件系统运行，首次在 Linux 服务器部署前需先初始化目录权限：

```bash
mkdir -p ./data/db ./data/uploads ./data/backups
chown -R 1001:1001 ./data

# 执行数据库迁移、初始化管理员密码并启动服务
docker compose -f compose.1panel.yaml --profile maintenance run --rm migrate
docker compose -f compose.1panel.yaml --profile maintenance run --rm -e ADMIN_USERNAME=soman -e ADMIN_PASSWORD="请替换为强密码" migrate node scripts/admin-init-runtime.mjs
docker compose -f compose.1panel.yaml up -d app

# 容器内在线热备（直接输出到宿主机 ./data/backups/）与孤儿图标清理
docker exec nav-app node scripts/backup.mjs
docker exec nav-app node scripts/cleanup-logos.mjs --dry-run
```

## 数据备份与恢复

```powershell
# 生成在线一致性 SQLite 快照（默认输出至 data/backups/）
pnpm db:backup

# 停止应用后从指定快照恢复（自动先为当前库生成回滚副本）
pnpm db:restore -- data/backups/nav-20261208-160000.db --confirm
```

## 质量检查与构建

```powershell
pnpm verify
```

`pnpm verify` 依次执行 `typecheck`、`lint`、`boundaries`（模块边界检查）、单元测试与 `next build` 生产构建。

## 文档索引

- [项目工程规范](AGENTS.md)
- [技术方案与对比汲取清单](docs/DESIGN_AND_COMPARISON.md)
- [页面清单与数据结构设计](docs/PAGES_AND_DATA.md)
