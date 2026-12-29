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

## 1Panel 线上部署（Node.js 运行环境源码模式）

线上推荐使用 1Panel 的 **Node.js 24 运行环境 + 源码目录** 直接部署与更新，推送到 GitHub 后仅运行 [CI Verify](.github/workflows/ci.yml) 做代码质量检查，不自动构建或推送容器镜像。完整步骤（环境创建、依赖安装、数据迁移、OpenResty 反代与强制 HTTPS、日常一键升级）请查看 [1Panel Node.js 运行环境源码部署手册](docs/SOURCE_1PANEL_DEPLOY.md)。

常用容器内运维命令：

```bash
# 首次或依赖变更后安装依赖、执行迁移、构建生产产物
pnpm install --frozen-lockfile
pnpm db:migrate
ADMIN_USERNAME=soman ADMIN_PASSWORD="请替换为强密码" pnpm admin:init
pnpm build

# 在线热备（输出至 data/backups/）与孤儿图标清理预览
pnpm db:backup
pnpm logos:cleanup -- --dry-run
```

> 仓库仍保留 [Dockerfile](Dockerfile) 与 [compose.1panel.yaml](compose.1panel.yaml)，如需本地或单机容器构建验证，可执行 `docker build -t nav:local .` 并在 `.env` 中设置 `NAV_IMAGE=nav:local`。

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
- [1Panel Node.js 运行环境源码部署手册](docs/SOURCE_1PANEL_DEPLOY.md)
- [线上管理员账号查询与密码重置手册](docs/ADMIN_ACCOUNT_RECOVERY.md)
- [技术方案与对比汲取清单](docs/DESIGN_AND_COMPARISON.md)
- [页面清单与数据结构设计](docs/PAGES_AND_DATA.md)
