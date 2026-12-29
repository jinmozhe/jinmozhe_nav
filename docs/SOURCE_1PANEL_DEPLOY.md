# 1Panel Node.js 运行环境源码部署手册（方案 A）

本手册适用于在 1Panel 中通过 **Node.js 运行环境 + 项目源码目录** 直接部署和更新拾径导航（单端版）的场景，无需在云端构建或推送 Docker 镜像。

## 1. 服务器前置要求

在开始部署前，请确认线上服务器满足以下条件：

- **内存与 Swap**：本项目基于 Next.js 16 + TypeScript，每次更新源码后需在容器内执行 `pnpm build` 编译打包。建议服务器具备 **4GB 及以上内存**；若为 **2GB 内存** 服务器，请先在 1Panel 的 **主机 -> 工具箱 -> Swap** 中配置至少 `2GB` 到 `4GB` 的虚拟内存，防止构建过程因内存不足中断。
- **Node.js 版本**：`package.json` 要求 `Node.js >= 24.0.0`，创建运行环境时请选择 `24.x` 版本。
- **镜像类型建议**：在 1Panel 创建 Node.js 运行环境时，优先选择标准 Debian（glibc）版 `node:24` 镜像，尽量避免选择 `alpine`（musl）版本，以免 `better-sqlite3` 和 `sharp` 缺少预编译二进制文件导致安装失败。
- **Web 服务**：确认 1Panel 应用商店已安装 **OpenResty**，用于绑定域名、配置反向代理与强制 HTTPS。

## 2. 准备服务器源码目录

选择一个固定目录存放项目源码与数据，例如 `/opt/1panel/www/sites/nav`（下文均以此路径为例，你也可以改为自己习惯的目录）。

支持以下两种方式将源码放到服务器：

### 方式一：通过 Git 克隆（推荐，后续更新最省事）

在 1Panel **主机 -> 终端** 或 SSH 中执行：

```bash
mkdir -p /opt/1panel/www/sites
cd /opt/1panel/www/sites
git clone <你的仓库地址> nav
```

### 方式二：通过 1Panel 文件管理上传源码压缩包

在本地打包源码后上传至 `/opt/1panel/www/sites/nav` 并解压。打包时**务必排除以下目录与文件**：

- `node_modules/`（Windows 本机依赖包含平台原生二进制，上传到 Linux 容器会报错）
- `.next/`（必须在 Linux 容器内重新构建）
- `.env`（防止覆盖线上生产配置）
- `data/`（避免误覆盖线上数据库与图标；如需迁移本地数据，请按第 6 节操作）

## 3. 配置生产环境变量 `.env`

在项目根目录创建 `/opt/1panel/www/sites/nav/.env`。先在终端生成一段 64 位随机密钥：

```bash
openssl rand -hex 32
```

然后写入 `.env`（按实际域名替换 `APP_ORIGIN`，并将上方随机串填入 `AUTH_SECRET`）：

```env
APP_ENV=production
APP_ORIGIN=https://nav.example.com
AUTH_SECRET=替换为上方生成的至少32位随机字符串
DATABASE_PATH=./data/db/nav.db
UPLOADS_PATH=./data/uploads
LOG_LEVEL=info

# 可选：若线上服务器在国内且后台需要抓取境外站点标题与图标，可取消下方注释并配置代理
# FETCH_PROXY_URL=http://127.0.0.1:7890
FETCH_FAVICON_FALLBACK=true
```

生产环境配置校验规则（见 `src/platform/config/env.ts`）：

- `APP_ENV=production` 必须在执行 `pnpm build` 前配置完成，构建时会据此启用生产级安全响应头（HSTS 与严格 CSP）。
- `APP_ORIGIN` 必须以 `https://` 开头，且末尾**不要带斜杠 `/` 或子路径**。
- `AUTH_SECRET` 长度必须至少 32 位，不能保留 `.env.example` 中的占位字符串。

## 4. 在 1Panel 创建 Node.js 运行环境

进入 1Panel 面板，点击左侧 **网站 -> 运行环境 -> Node.js -> 创建运行环境**，按以下参数填写：

| 配置项 | 推荐值 | 说明 |
| --- | --- | --- |
| 名称 | `nav-node24` | 自定义，便于识别 |
| 源码目录 | `/opt/1panel/www/sites/nav` | 指向第 2 步的源码根目录 |
| Node 版本 | `24.x` | 必须 >= 24，优先标准非 Alpine 镜像 |
| 包管理器 | `pnpm` | 若面板未提供该选项，可先选 `npm` 并在容器内启用 `corepack` |
| 启动脚本 | `start` | 对应 `package.json` 的 `next start --hostname 0.0.0.0` |
| 端口 | `3000` | 应用默认监听 `3000` 端口 |
| 镜像加速源 | `https://registry.npmmirror.com` | 国内服务器建议配置，加速依赖安装 |

点击确认创建运行环境。

> 说明：首次创建时由于尚未安装依赖和执行 `pnpm build`，容器启动后可能会暂时报错或处于重启状态，属于正常现象。完成第 5 步初始化后再重启即可恢复正常。

## 5. 进入容器完成首次初始化

进入 1Panel **容器 -> 容器**，找到刚才创建的运行环境容器（例如 `nav-node24`），点击操作列的 **终端** 进入容器（也可在宿主机 SSH 中执行 `docker exec -it <容器名> bash` 或 `sh`）。

在容器内的项目工作目录依次执行以下命令：

### 5.1 核对 Node 版本并启用 pnpm

```bash
node -v
corepack enable
pnpm -v
pnpm config set registry https://registry.npmmirror.com
```

### 5.2 安装项目依赖并自检原生模块

```bash
pnpm install --frozen-lockfile
```

验证 `sharp` 与 `better-sqlite3` 在当前 Linux 容器内均可正常加载：

```bash
node -e "const sharp = require('sharp'); console.log('sharp ok:', sharp.versions.vips)"
node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close(); console.log('better-sqlite3 ok')"
```

> 若安装阶段提示缺少编译工具（`gyp ERR` / `python3` / `make` / `g++`），可在 Debian 容器内补装工具链后重试：
>
> ```bash
> apt-get update && apt-get install -y --no-install-recommends python3 make g++
> pnpm install --frozen-lockfile
> ```

### 5.3 初始化数据库结构与管理员账号

如果是全新空库部署，依次执行迁移和管理员初始化（如果要迁移本机已有数据库，请先看第 6 节）：

```bash
# 1. 创建目录并执行数据库迁移
mkdir -p ./data/db ./data/uploads ./data/backups
pnpm db:migrate

# 2. 初始化单管理员账号（用户名默认 soman，密码长度 6 到 128 位）
ADMIN_USERNAME=soman ADMIN_PASSWORD="请替换为强密码" pnpm admin:init
```

### 5.4 执行生产构建并重启运行环境

```bash
pnpm build
```

等待构建成功后，回到 1Panel **网站 -> 运行环境**，点击该运行环境的 **重启** 按钮。

随后在宿主机终端验证应用健康接口（若宿主机映射了 `3000` 端口）：

```bash
curl -i http://127.0.0.1:3000/api/health/ready
```

或在容器内验证：

```bash
node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(async r => console.log(r.status, await r.text()))"
```

返回状态码 `200` 且内容为 `{"status":"ready"}` 即说明服务已正常启动。

> 关于日志中的 `standalone` 提示：因为项目 [next.config.ts](../next.config.ts) 保留了 `output: "standalone"` 以兼容容器镜像方案，使用 `pnpm start`（`next start`）启动时日志里可能会打印一行关于 `output: standalone` 的提示。在完整源码目录下运行可忽略该提示，页面、API、环境变量加载与图标服务均正常工作。

## 6. 迁移本机已有数据到线上（可选）

如果你本机 `data/` 目录下已经录入了站点、账号和抓取好的本地图标，请按以下无损步骤迁移（**切勿直接复制运行中的 `nav.db`**，因为 SQLite WAL 模式下最新数据可能还留在 `nav.db-wal` 文件中）：

1. 在本地电脑项目根目录执行在线热备，生成完整单文件快照：

   ```powershell
   pnpm db:backup
   ```

2. 找到 `data/backups/` 下刚生成的最新 `.db` 文件，将其上传到服务器 `/opt/1panel/www/sites/nav/data/db/nav.db`。如果服务器该目录下已存在旧的 `nav.db-wal` 或 `nav.db-shm`，先一并删除。
3. 将本地 `data/uploads/logos/` 打包上传，并解压到服务器 `/opt/1panel/www/sites/nav/data/uploads/logos/`。
4. 进入运行环境容器执行迁移，确保表结构与当前代码同步：

   ```bash
   pnpm db:migrate
   ```

5. 如需修改线上管理员密码，再执行一次 `ADMIN_USERNAME=soman ADMIN_PASSWORD="新强密码" pnpm admin:init`；不改密码则跳过此步。
6. 回到 1Panel 重启运行环境。

## 7. 在 1Panel 创建网站、绑定域名与强制 HTTPS

1. **域名解析**：先将你的域名（与 `.env` 中 `APP_ORIGIN` 完全一致）解析到服务器公网 IP。
2. **创建网站并关联运行环境**：
   - 进入 1Panel **网站 -> 网站 -> 创建网站**。
   - 选择 **运行环境** 页签，选择第 4 步创建的 `nav-node24` 运行环境，填入主域名并保存。
   - 绑定后，后续在 1Panel 中重启该网站的运行环境时，会自动同步重启对应的 Node.js 容器。
3. **申请证书并开启强制 HTTPS（必须）**：
   - 进入该网站的 **配置 -> HTTPS**，申请并启用 Let's Encrypt 证书。
   - 开启 **强制 HTTPS**。生产环境会话 Cookie 为 `__Host-nav_soman_session`，浏览器仅在 HTTPS 下允许写入，未开启 HTTPS 会导致后台登录状态无法保持。
4. **核对反向代理配置**：
   - 打开该网站的 **配置 -> 配置文件**（或 **反向代理 -> 源文**），确认代理配置保留了以下请求头与上传大小限制（用于登录 IP 限流、Next.js Server Actions 来源校验和站点图标上传）：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
client_max_body_size 10m;
```

## 8. 日常源码更新流程

日常修改代码后，只需按以下流程更新即可。

### 8.1 仅更新业务源码（依赖未变动）

1. 将最新源码同步到服务器 `/opt/1panel/www/sites/nav`（使用 `git pull`，或覆盖源码文件并保留服务器上的 `.env` 和 `data/`）。
2. 进入运行环境容器终端，依次执行备份、迁移和重新编译：

   ```bash
   pnpm db:backup && pnpm db:migrate && pnpm build
   ```

3. 确认构建无报错后，在 1Panel 面板点击 **重启运行环境**，更新立即生效。

### 8.2 依赖有更新（`package.json` 或 `pnpm-lock.yaml` 有改动）

在容器终端中多加一步依赖安装即可：

```bash
pnpm db:backup && pnpm install --frozen-lockfile && pnpm db:migrate && pnpm build
```

构建完成后，在 1Panel 面板点击 **重启运行环境**。

> 注意：务必等 `pnpm build` 完全成功后再重启运行环境。如果中途报错，请先排查错误或回退源码再重启，避免中断线上服务。

## 9. 数据定时热备、恢复与图标清理

### 9.1 每日自动在线热备

在 1Panel **计划任务 -> 创建任务 -> Shell 脚本** 中新增每日定时任务（将 `<容器名>` 替换为你的运行环境容器名，例如 `nav-node24`）：

```bash
docker exec <容器名> node scripts/backup.mjs
```

热备脚本使用 SQLite 在线备份接口并自动校验完整性，快照会保存到 `/opt/1panel/www/sites/nav/data/backups/`，可在 1Panel 中配合目录备份定期同步到云存储。

### 9.2 从快照恢复数据库

1. 先在 1Panel **网站 -> 运行环境** 中停止该运行环境，避免恢复期间有并发写入。
2. 在宿主机（若已装 Node 24）或临时启动容器终端执行恢复命令（恢复前会自动为当前库保留一份 `pre-restore-*.db` 回滚快照）：

   ```bash
   node scripts/restore.mjs data/backups/nav-20261211-030000.db --confirm
   ```

3. 恢复完成后重新启动运行环境。

### 9.3 清理孤儿图标文件

长期删除或替换站点图标后，可在容器终端定期预演并清理未被引用的本地图标：

```bash
# 先预览将被清理的文件，不执行删除
pnpm logos:cleanup -- --dry-run

# 确认无误后执行清理
pnpm logos:cleanup
```

## 10. 上线验收与常见排障

### 10.1 上线验收清单

- 访问 `https://你的域名`：公开导航列表与分类切换正常，页面、侧栏和页脚无任何后台管理链接。
- 访问 `https://你的域名/login` 与 `https://你的域名/admin`：均返回 `404`。
- 访问 `https://你的域名/soman`：管理员登录成功，刷新页面后依然保持登录状态。
- 后台测试新增站点、自动抓取元信息或手工上传图标：确认 `/api/logos/...` 正常显示。

### 10.2 常见问题排查

| 现象 | 常见原因 | 处理方法 |
| --- | --- | --- |
| 启动报错 `应用配置校验失败` | `.env` 中 `APP_ORIGIN` 不是 `https://`、末尾带了 `/`，或 `AUTH_SECRET` 不足 32 位 / 未替换占位符 | 按第 3 节修正 `.env` 后重启运行环境 |
| `pnpm build` 卡死或报 `Killed` | 服务器内存不足，触发系统 OOM | 在 1Panel 开启 `2GB` 到 `4GB` Swap，或执行 `NODE_OPTIONS="--max-old-space-size=1536" pnpm build` |
| 登录接口成功但刷新页面退回登录页 | 未开启 HTTPS，或反代缺少 `X-Forwarded-Proto` 透传 | 确认已开启强制 HTTPS，并按第 7 节补齐反代请求头 |
| `better-sqlite3` 或 `sharp` 加载报错 | 上传了 Windows 的 `node_modules`，或使用了不兼容的 Alpine 镜像 | 删除服务器 `node_modules`，确认使用 Debian 系 Node 24 镜像后重新执行 `pnpm install --frozen-lockfile` |
| 后台抓取境外站点图标失败 | 服务器无法直连目标站点或公网图标缓存源 | 在 `.env` 中配置 `FETCH_PROXY_URL` 代理地址并重启运行环境 |
| 忘记线上管理员账号或密码 | 密码采用 `scrypt` 单向哈希存储，无法反查明文 | 按 [线上管理员账号查询与密码重置手册](ADMIN_ACCOUNT_RECOVERY.md) 在容器终端查询用户名、重置密码或清除登录限流 |
