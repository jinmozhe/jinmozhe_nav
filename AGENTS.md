# 项目工程准则

本文件定义本单端导航项目的架构红线、数据安全边界和开发规范。

## 项目定位与边界

- 本项目为单管理员个人全栈导航工作台，采用 Next.js 单体应用（`output: "standalone"`）加本地 SQLite，不引入 FastAPI、Umi、PostgreSQL 或 Redis。
- 历史参考项目（`pinjie-fullstack-nav` 与 `solo-nav`）仅作架构与交互参考，运行时绝对禁止依赖工作区外路径。
- 业务模块位于 `src/features/`，基础设施位于 `src/platform/`，跨模块通用纯函数与基础 UI 位于 `src/shared/`；页面路由与跨 Feature 协作只通过各 Feature 根目录 `index.ts` 公开导出，禁止跨模块深层导入。

## 访问控制与安全红线

1. **零前台管理暴露**：首页、分类筛选页、`/top`、独立私密导航页、侧栏和页脚不得渲染任何指向 `/soman`、登录页或管理功能的链接与文字。
2. **隐藏路由与防爬虫**：`/login` 与 `/admin` 不存在并保持 404；`/soman` 与 `/soman/*` 所有页面及响应统一设置 `X-Robots-Tag: noindex, nofollow` 与 `Cache-Control: no-store`；`robots.txt` 不列出 `/soman` 路径。
3. **服务端数据隔离**：是否登录以服务端校验 HttpOnly Session Cookie 为准；未登录时，数据库查询必须过滤 `requiresLogin = true`、未发布或已软删除数据，绝不下发外网账号表（`site_accounts`）任何字段。
4. **受保护图标资源**：站点本地 Logo 通过受控接口 `/api/logos/[key]/[size]` 输出；当该 Logo 仅被受限分类或未发布站点引用时，未登录访问必须返回 404。
5. **公网防暴力破解**：`/soman` 登录操作必须经过 SQLite 持久化限流与密码 `scrypt` 校验（使用 `timingSafeEqual`）。
6. **外网安全抓取与图片校验**：抓取站点元信息前必须校验证书协议、解析并阻断内网/保留 IP（防 SSRF），设置超时和字节上限；图片上传和抓取结果均经 `sharp` 剥离元数据并重编码为 WebP，拒绝 SVG 与超大图像。

## 数据与运维规范

- 数据库 Schema 唯一来源为 `src/platform/db/schema/`，结构变化必须通过 `pnpm db:generate` 生成迁移并由 `pnpm db:migrate`（或容器运行时迁移脚本）执行。
- 生产环境将 SQLite 文件、上传 Logo 与备份快照统一挂载到单一宿主机持久目录（`./data:/app/data`），应用容器保持非 Root（UID/GID `1001`）运行与只读根文件系统。
- 所有源码、配置和 Markdown 文档统一保存为 UTF-8 无 BOM 并保留末尾换行；所有代码注释与文档使用中文。
