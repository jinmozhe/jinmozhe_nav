# 技术方案、项目对比与能力汲取清单

本文档记录本项目的总体架构设计，明确其与历史参考项目 `pinjie-fullstack-nav`、`solo-nav` 的边界区别，以及融合的功能与工程能力。

## 1. 总体技术方案

### 1.1 运行架构

```text
公网用户 / 管理员浏览器
  |
  +--> 1Panel OpenResty (HTTPS 反向代理, 映射至 127.0.0.1:3000)
          |
          +--> 单容器 Next.js 16 Standalone 应用
                  |-- 公开导航前台: /, /top, 可配置独立页（默认 /x）
                  |-- 隐藏管理控制台: /soman, /soman/*
                  |-- 受控接口: /api/logos/[key]/[size], /api/soman/*, /api/health/*
                  |-- 本地存储: /app/data/db/nav.db (SQLite WAL)
                  |-- 图标存储: /app/data/uploads/logos/
```

### 1.2 核心技术栈选型

| 层级 | 选型 | 理由与说明 |
| --- | --- | --- |
| 应用框架 | Next.js 16 App Router (`standalone`) | 单进程同时承担 SSR 前台展示、管理端页面渲染与服务端数据写入 |
| 数据库 | SQLite (`better-sqlite3`, WAL 模式) + `Drizzle ORM` | 单文件持久化，零独立数据库容器维护，类型安全查询与迁移 |
| 认证机制 | 单管理员数据库会话 + `scrypt` 哈希 + SQLite 登录限流 | 无需 2FA、无需 RBAC，通过 HttpOnly Cookie 与服务端会话表管理登录态 |
| 前台与后台 UI | Tailwind CSS + 拾径导航浅色样式 Tokens + `lucide-react` | 统一前后两套界面风格，免去 Umi/Ant Design Pro 沉重依赖 |
| 图标处理 | `sharp` | 校验真实位图格式、剥离 EXIF 元数据并生成 `64x64` 与 `128x128` WebP |
| 网页抓取 | `parse5` + `ipaddr.js` | 解析目标站点标题、简介、Favicon，并在请求前阻断内网 IP |
| 部署方案 | Docker 单镜像 + `compose.1panel.yaml` | 仅需 1 个容器、1 个统一宿主机数据目录（`./data:/app/data`）与 1Panel OpenResty 反向代理，整站备份只需拷贝 `./data` |

## 2. 与两个已有项目的核心区别

| 对比维度 | `pinjie-fullstack-nav` | `solo-nav` | 本项目（单端版） |
| --- | --- | --- | --- |
| 服务拆分 | 三端分离（FastAPI + Umi Admin + Next.js） | 单端 Next.js | 单端 Next.js |
| 数据库与缓存 | PostgreSQL + Redis | SQLite | SQLite |
| 访问权限策略 | 前台公开浏览 + 按需跨端授权解锁隐藏分类与凭据 | 全站强制登录后可见，公开访客零内容 | 前台公开浏览 + `/soman` 登录后同一浏览会话解锁隐藏分类与凭据 |
| 认证与安全要求 | 双域 Cookie、37 项 RBAC 权限、普通用户注册 | Better Auth + 强制 TOTP 双因素认证 | 单管理员密码登录 + SQLite 限流，取消 2FA 与普通用户体系 |
| 登录入口位置 | 前台顶部显示“管理员登录”按钮 | `/login` 暴露且全站自动重定向 | 前台零入口，仅固定路径 `/soman` 提供登录与管理 |
| 分类层级 | 一级分类 + 20 个内置图标 + 登录可见开关 | 两级分类 + 归档 | 一级分类 + 20 个内置图标 + 登录可见开关 |
| 站点扩展字段 | 置顶 `/top`、独立 `/x`、多条结构化外网账号密码 | 归档三态、`detail` 长文本、深色模式 | 置顶 `/top`、独立 `/x`、多条结构化外网账号密码，纯浅色样式 |

## 3. 功能与技术汲取明细

### 3.1 从 `pinjie-fullstack-nav` 汲取的能力

1. **拾径导航浅色视觉体系**：保留暖橙点缀（`#b9471c` / `#f26b38`）与浅灰白卡片布局，包含固定顶部栏、左侧分类图标导航与标签云、右侧分组卡片网格（每组最多预览 8 个站点，附总数与“查看全部”）。
2. **卡片外链与详情弹窗分离交互**：卡片右上角图标直接新标签页外跳，点击卡片主体弹出详情弹窗；弹窗展示大图标、单行省略完整网址、通栏简介、分类标签跳转链接，以及授权后的账号凭据区域。
3. **一级分类与 20 个内置语义图标**：支持 `code`、`book`、`tool`、`app`、`globe`、`cloud`、`database`、`api`、`design`、`image`、`video`、`music`、`ai`、`chart`、`education`、`news`、`community`、`shopping`、`game`、`security` 20 个内置图标及默认文件夹图标，保留“仅管理员登录后可见”开关与未分类暂存保护。
4. **多条结构化外网账号凭据**：每站点支持多条独立启停的外网账号资料（标签、用户名、明文密码、备注），弹窗按启用优先与更新时间排序展示，支持单字段一键复制。
5. **独立 `/top` 与可配置独立私密页（默认 `/x`）**：`/top` 聚合当前身份可见的所有置顶站点并分页；独立私密页数据直接入 SQLite `private_sites` 表，访问路径默认 `/x` 并支持在管理后台修改或关闭，自动禁用搜索引擎收录与缓存。
6. **站点筛选与排序语义**：名称或域名大小写不敏感包含匹配，分类与标签交叉筛选；站点按 `sortOrder ASC, id DESC` 排序，新建站点默认排序值 `1000000`。
7. **已有数据迁移兼容**：保留兼容 `pinjie-fullstack-nav` 已有 484 个站点、23 个分类与 132 个标签的数据导出导入路径。

### 3.2 从 `solo-nav` 汲取的能力

1. **Next.js 单体工程骨架**：单一 `package.json`、Standalone 输出、垂直 Feature 模块隔离以及 `dependency-cruiser` 边界约束。
2. **SQLite WAL 与 Drizzle 迁移体制**：单文件本地数据库，开启 `WAL`、`foreign_keys = ON` 与 `busy_timeout`，配备独立运行时迁移脚本、管理员初始化脚本、在线备份恢复脚本与孤儿图标清理脚本。
3. **安全图片管道（`sharp`）**：基于真实文件头检测格式，清除元数据并重编码为 `64x64` 与 `128x128` WebP，Logo 文件通过受控 Route Handler 按权限输出。
4. **安全网页元信息抓取（`parse5` + `ipaddr.js`）**：输入 URL 抓取网页标题、描述与 Favicon 图标，请求前解析 DNS 并拦截环回地址、内网网段与非标准危险协议。
5. **单容器 1Panel 生产编排**：通过 [compose.1panel.yaml](../compose.1panel.yaml) 实现非 Root 用户（UID/GID `1001`）、只读根文件系统、单宿主机持久目录（`./data:/app/data`）与 `/api/health/ready` 健康探针。
6. **轻量化管理子路由与回收站机制**：在 `/soman` 下拆分为清晰的站点、分类、标签、回收站与系统设置子页，保留软删除回收站与二次确认永久删除。
