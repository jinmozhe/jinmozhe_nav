# 页面清单、鉴权矩阵与数据结构设计

本文档定义本项目的完整路由清单、接口权限边界以及 SQLite 数据表结构。

## 1. 页面与路由清单

### 1.1 前台页面（支持公开浏览，管理员登录后自动解锁隐藏内容）

| 路径 | 页面名称 | 权限与可见范围 | 核心功能 |
| --- | --- | --- | --- |
| `/` | 拾径导航首页 | 公开访问；已登录自动追加受限分类 | 默认按一级分类分组预览（每组最多 8 项）；支持 `category`、`tag`、`search`（名称/域名）及交叉筛选、分页、站点详情弹窗（含外网账号展示） |
| `/top` | 置顶站点汇总 | 公开访问；已登录自动包含受限分类置顶站 | 展示所有当前身份可见且已置顶的已发布站点，每页 24 项，沿用卡片与详情弹窗交互 |
| `/<slug>`（默认 `/x`） | 独立私密导航页 | 公开访问（`noindex, nofollow`，`no-store`） | 实时读取 SQLite `private_sites` 表中已启用站点渲染；路径后缀由后台 `private_nav_slug` 控制（默认 `x`，留空则返回 404），完全无需维护外部 JSON 文件 |

> 注：前台所有页面、导航栏与页脚均不出现任何登录、注册或 `/soman` 入口；`/login` 与 `/admin` 默认返回 404。

### 1.2 管理端页面（固定隐藏入口 `/soman`）

所有 `/soman/*` 页面均附加 `X-Robots-Tag: noindex, nofollow` 与 `Cache-Control: no-store`。

| 路径 | 页面名称 | 未登录行为 | 已登录功能 |
| --- | --- | --- | --- |
| `/soman` | 入口与控制台概览 | 显示单管理员密码登录表单 | 展示导航数据统计（公开站数、隐藏站数、置顶站数、回收站数、凭据数）、快捷操作入口、返回公开首页按钮及退出登录按钮 |
| `/soman/sites` | 站点管理 | 服务端重定向 `/soman` | 站点列表（支持分类/标签/状态/关键词筛选）、新建与编辑站点（支持输入网址一键抓取标题/简介/图标、上传本地图标、设置分类/标签/置顶/发布/排序）、快速启停/置顶切换、软删除移入回收站、外网账号凭据抽屉管理 |
| `/soman/private` | 独立私密页管理 | 服务端重定向 `/soman` | 配置独立导航页路径后缀（默认 `x`，留空关闭），维护 `private_sites` 站点列表（搜索、新建、编辑、启停、删除与批量 JSON 导入） |
| `/soman/categories` | 一级分类管理 | 服务端重定向 `/soman` | 一级分类列表、新建与编辑（名称、20 种内置图标选择与预览、描述、排序、启用状态、“仅管理员登录后可见”开关）、快速启停与安全删除（有站点引用时阻止） |
| `/soman/tags` | 标签管理 | 服务端重定向 `/soman` | 标签列表、新建与编辑（名称、描述、排序、启用状态）、快速启停、删除标签（展示受影响站点数量并解除关联） |
| `/soman/trash` | 回收站管理 | 服务端重定向 `/soman` | 查看已软删除站点列表，支持筛选、单条/批量恢复至正常列表，以及二次确认后的永久删除（级联删除站点下所有账号资料与标签关联） |
| `/soman/settings` | 站点设置与安全 | 服务端重定向 `/soman` | 维护全局站点资料（站点名称、浏览器标题、描述、关键词、页脚版权后缀、站点 Logo 上传）、修改管理员密码、查看及撤销当前其他登录会话 |

### 1.3 服务端接口与 Route Handler

| 路径 | 方法 | 鉴权要求 | 用途 |
| --- | --- | --- | --- |
| `/api/logos/[key]/[size]` | `GET` | 按归属站点动态鉴权 | 读取 `64` 或 `128` 像素 WebP 站点或品牌图标；仅被未发布或受限分类站点引用的图标在未登录时返回 404 |
| `/api/soman/fetch-meta` | `POST` | 必须已登录（`/soman` 会话） | 服务端安全抓取目标公网网址的标题、描述及 Favicon（转存临时预览或入库） |
| `/api/soman/sites/[id]/accounts` | `GET` | 必须已登录 | 详情弹窗或管理抽屉按需读取单站点所有外网账号与明文密码备注 |
| `/api/health/live` | `GET` | 公开 | 进程存活检查，供容器健康检测使用 |
| `/api/health/ready` | `GET` | 仅容器内网探测 | 验证 SQLite 可读可写与数据目录可用性 |

## 2. SQLite 数据模型设计

核心业务数据表位于 `src/platform/db/schema/`：

### 2.1 `admin_config`（唯一管理员凭证）

- `id`: 固定单行标识
- `username`: 管理员登录名（默认 `soman`）
- `password_hash`: `scrypt` 随机盐哈希
- `session_version`: 整型（改密或踢出全部会话时自增，使所有旧会话立即失效）
- `updated_at`: 更新时间戳

### 2.2 `admin_sessions`（管理员登录会话）

- `id`: UUID v7
- `token_hash`: 会话令牌 SHA-256 哈希
- `session_version`: 签发时对应的账号版本
- `ip_address`: 脱敏或记录来源 IP
- `user_agent`: 客户端标识摘要
- `expires_at`: 过期时间
- `created_at`: 创建时间

### 2.3 `rate_limits`（登录防爆破计数）

- `key`: 限流键（例如 `login:<ip>`）
- `count`: 窗口内失败次数
- `reset_at`: 窗口重置时间戳

### 2.4 `categories`（一级导航分类）

- `id`: UUID v7
- `name`: 唯一名称（1 至 100 字符）
- `icon_key`: 可空内置图标枚举（20 选 1，空值展示默认文件夹图标）
- `description`: 分类说明
- `sort_order`: 排序值（默认 `0`，升序）
- `is_active`: 布尔（停用后对应站点在前台隐藏）
- `requires_login`: 布尔（仅管理员登录后可见）
- `created_at` / `updated_at`: 时间戳

### 2.5 `tags`（站点标签）

- `id`: UUID v7
- `name`: 唯一名称
- `description`: 标签说明
- `sort_order`: 排序值
- `is_active`: 布尔
- `created_at` / `updated_at`: 时间戳

### 2.6 `sites`（导航站点）

- `id`: UUID v7
- `name`: 站点名称
- `name_search`: 小写化名称冗余字段（加速不区分大小写子串搜索）
- `url`: 站点完整网址（HTTP/HTTPS）
- `host`: 小写化域名主机部分（用于域名包含匹配与展示）
- `description`: 站点简介
- `category_id`: 可空外键关联 `categories.id`（`ON DELETE RESTRICT`）
- `logo_key`: 可空本地 WebP 图标随机目录键（对应 `<key>/64.webp` 与 `<key>/128.webp`）
- `sort_order`: 排序值（默认 `1000000`，查询按 `sort_order ASC, id DESC`）
- `is_published`: 布尔（未分类站点禁止发布）
- `is_pinned`: 布尔（是否在 `/top` 页面展示，未分类站点禁止置顶）
- `deleted_at`: 可空软删除时间戳（非空表示进入回收站）
- `created_at` / `updated_at`: 时间戳

### 2.7 `site_tags`（站点标签关联）

- `site_id` + `tag_id` 联合主键，均级联删除（`ON DELETE CASCADE`）。

### 2.8 `site_accounts`（站点外网账号与明文备注）

- `id`: UUID v7
- `site_id`: 外键关联 `sites.id`（`ON DELETE CASCADE`）
- `label`: 账号标签（如“个人主号”“测试账号”）
- `username`: 登录用户名
- `password`: 明文密码（按个人凭据资料库需求原样存储，仅登录后服务端下发）
- `notes`: 补充备注
- `sort_order`: 排序值
- `is_active`: 启用状态
- `created_at` / `updated_at`: 时间戳

### 2.9 `private_sites`（独立私密导航站点）

- `id`: UUID v7
- `name`: 站点名称
- `url`: 规范化 HTTP/HTTPS 网址（唯一索引）
- `description`: 站点简介
- `sort_order`: 排序值（默认 `0`，升序）
- `is_active`: 启用状态（停用后独立页不展示）
- `created_at` / `updated_at`: 时间戳

### 2.10 `site_settings`（单行站点资料配置）

- `id`: 固定 `default`
- `site_name`: 站点名称（默认“拾径导航”）
- `site_title`: 浏览器页面标题（默认“拾径导航 · 实用网站与在线工具导航”）
- `site_description`: SEO 描述
- `site_keywords`: 关键词
- `footer_copyright`: 页脚版权后缀
- `private_nav_slug`: 独立私密导航页路径后缀（默认 `x`，留空关闭）
- `site_logo_key`: 可空站点品牌 Logo 目录键
- `updated_at`: 更新时间戳
