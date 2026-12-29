# 线上管理员账号查询与密码重置手册

本手册适用于已部署在 1Panel 服务器上的拾径导航（单端版），覆盖 **Node.js 运行环境源码部署** 与 **Docker 镜像部署** 两种线上运行方式。所有命令均在容器内通过项目内置的纯 Node 运行时能力执行，修改直接写入 SQLite 数据库，**操作完成后立即生效，无需重启容器**。

## 原理说明

- **管理员用户名可查询**：单管理员用户名以明文形式存储在 SQLite 数据库 `admin_config` 表中（默认用户名为 `soman`）。
- **管理员密码仅支持重置**：密码采用 `scrypt` 随机盐单向哈希存储（见 `src/features/auth/password.ts`），无法反查明文，忘记后需通过内置脚本 `scripts/admin-init-runtime.mjs` 重置。
- **重置会自动踢出旧会话**：执行重置脚本会同步递增 `session_version` 并清空 `admin_sessions` 表，原有登录状态全部失效。

## 1. 进入线上容器终端

任选以下一种方式进入应用容器即可。

### 方式一：通过 1Panel 面板进入（推荐）

1. 登录 1Panel 面板，点击左侧 **容器 -> 容器**。
2. 找到导航项目对应的运行容器（常见名称为 `nav-node24` 或 `nav-app`）。
3. 点击操作列的 **终端**，Shell 选择 `bash` 或 `sh`，点击 **连接**。
4. 执行 `pwd` 确认当前处于项目根目录（镜像部署通常为 `/app`，源码部署通常为你的源码目录，例如 `/opt/1panel/www/sites/nav`）。

### 方式二：通过宿主机 SSH 进入

在服务器 SSH 终端中执行（将 `<容器名>` 替换为实际容器名）：

```bash
docker exec -it <容器名> bash
```

若容器内未安装 `bash`，将命令末尾的 `bash` 替换为 `sh`。

## 2. 查询当前管理员账号（只读）

如果不确定线上设置的管理员用户名，先在容器终端执行以下只读查询命令：

```bash
node --env-file-if-exists=.env -e 'const D=require("better-sqlite3");const db=new D(process.env.DATABASE_PATH||"./data/db/nav.db",{readonly:true});const row=db.prepare("SELECT username, session_version, updated_at FROM admin_config WHERE id = ?").get("default");console.log(row ? { username: row.username, sessionVersion: row.session_version, updatedAt: new Date(row.updated_at).toISOString() } : "未初始化管理员账号");db.close();'
```

输出说明：

- 正常情况会打印当前 `username`（用户名）、`sessionVersion`（会话版本）和 `updatedAt`（最后更新时间）。
- 如果输出 `未初始化管理员账号`，说明数据库尚未创建管理员记录，直接按第 3 节执行初始化即可。

## 3. 重置管理员账号与密码

### 3.1 在容器终端内执行

在容器终端中执行以下命令（将 `soman` 替换为目标用户名，将单引号内内容替换为新的强密码）：

```bash
ADMIN_USERNAME=soman ADMIN_PASSWORD='替换为你的新密码' node scripts/admin-init-runtime.mjs
```

### 3.2 在宿主机 SSH 中一行执行（无需先进入容器）

```bash
docker exec -e ADMIN_USERNAME=soman -e ADMIN_PASSWORD='替换为你的新密码' <容器名> node scripts/admin-init-runtime.mjs
```

### 3.3 参数与执行说明

- **统一使用 `node` 执行**：Docker 镜像版运行时容器默认未安装 `pnpm`，直接使用 `node scripts/admin-init-runtime.mjs` 在镜像部署和源码部署中均可直接运行。
- **用户名规则**：长度须在 1 到 64 个字符之间；如果省略 `ADMIN_USERNAME`，脚本默认写入 `soman`。若线上原本使用自定义用户名且想保留原名，请先按第 2 节查询后再填入对应值。
- **密码规则**：长度须在 6 到 128 个字符之间。
- **引号规范**：`ADMIN_PASSWORD` 务必使用**单引号**包裹，防止密码中的 `$`、`!`、`*` 等字符被 Shell 提前解析；密码本身避免包含单引号字符。
- **成功回显**：终端输出 `已重置管理员密码（用户名: ...，会话版本: ...），旧会话已全部失效` 即表示修改成功。

## 4. 解除登录失败限流锁定（按需）

系统在 `src/features/auth/service.ts` 中启用了 SQLite 持久化防爆破限流，同一 IP 在 10 分钟内最多尝试登录 8 次。超限后会返回 `429` 并提示稍后再试，且**重置密码脚本不会自动清理限流记录**。

如果重置前因试错次数过多被锁定，可在容器终端执行以下命令处理。

### 4.1 查看当前限流记录（只读）

```bash
node --env-file-if-exists=.env -e 'const D=require("better-sqlite3");const db=new D(process.env.DATABASE_PATH||"./data/db/nav.db",{readonly:true});console.log(db.prepare("SELECT key, count, reset_at FROM rate_limits").all());db.close();'
```

### 4.2 清空登录限流记录

```bash
node --env-file-if-exists=.env -e 'const D=require("better-sqlite3");const db=new D(process.env.DATABASE_PATH||"./data/db/nav.db");const res=db.prepare("DELETE FROM rate_limits").run();db.close();console.log("已清理限流记录条数:", res.changes);'
```

## 5. 登录验收与安全收尾

1. 在浏览器访问隐藏管理入口 `https://你的域名/soman`（前台页面无登录链接，`/login` 与 `/admin` 固定返回 404）。
2. 使用刚才设置的用户名与新密码登录，刷新页面确认登录状态正常保持。
3. **清理终端明文痕迹（建议）**：通过命令行环境变量传入的新密码可能会留在容器或宿主机的 Shell 历史记录中。完成应急登录后，建议直接在后台安全设置页面再次修改一次密码，或执行 `history -c` 清理当前会话历史。

## 6. 常见问题排查

| 现象或报错 | 常见原因 | 处理方法 |
| --- | --- | --- |
| `数据库文件不存在，请先执行迁移` | 当前终端不在项目根目录，或 `.env` 与容器环境变量中的 `DATABASE_PATH` 指向错误 | 先 `cd` 到项目根目录（镜像版为 `/app`），确认 `data/db/nav.db` 存在，或显式传入 `DATABASE_PATH=/app/data/db/nav.db` 再重试 |
| `管理员密码长度必须为 6 至 128 个字符` | 密码长度不足 6 位，或双引号内包含 `$` 等变量符号导致展开后变空 | 改用单引号包裹密码并确保长度在 6 到 128 位之间 |
| `Cannot find module 'better-sqlite3'` | 未在应用目录执行命令，或源码部署环境尚未安装依赖 | 切换到项目根目录；源码部署环境请先核对 `node_modules` 是否已安装完整 |
| 重置后仍提示 `尝试次数过多` | 同一 IP 在 10 分钟内错误次数达到 8 次上限 | 按第 4 节清空 `rate_limits` 表后立即重试登录 |
| 密码校验通过但刷新页面退回登录页 | 未开启 HTTPS，或 OpenResty 反代缺少 `X-Forwarded-Proto` 请求头导致 `__Host-` Cookie 未写入 | 参考 `docs/SOURCE_1PANEL_DEPLOY.md` 第 7 节检查强制 HTTPS 与反向代理请求头 |
