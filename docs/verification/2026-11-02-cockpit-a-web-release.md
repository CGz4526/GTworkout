# 2026-11-02 A 驾驶舱前端生产发布验证

## 发布标识

- 新版本：`training-v1-20261102-211f0df8`
- 上一版本：`training-v1-20261102-7a58c611`
- 范围：仅 Web；server/db 保持。
- 证据目录：`.cache/server-release/training-v1-20261102-211f0df8/`

## 本地与隔离检查

- `npm run build`、`npm run lint` 通过；18 个契约通过。
- `prepare-web-revision.ps1`：新 Web 镜像 `workout-web:training-v1-20261102-211f0df8`，包 SHA-256 `c7e6d9fa3d96b0be45db922423531f262a64f698ebb126b17b17df8fda3f2aa2`。
- `check-server-package.ps1`：30 项通过（合成 TLS、Nginx、SPA 深链、只读根、默认回环端口、server/db 无公开端口、日志边界等）。
- `stage-server-release.ps1 -AllowExistingProduction`：stage 成功、`STAGED_ONLY_NO_APPLICATION_OR_DATABASE_STARTED`，未启动应用。
- 发布前 active-release：`/opt/workout/releases/training-v1-20261102-7a58c611`。

## 服务器执行

`approved-web-update.sh` 输出：

- 发布前 server/db web：
  - server `0f980556085fb568c9d002e9ef2d2a8f9fa4d9767a36b91b64da83a59c395d8a`
  - db `6793a828f381fb42d472795bc5ce21e78d5e15a076ad95430c5d2281b8743084`
  - web before `workout-web:training-v1-20261102-7a58c611`
- 数据库逻辑备份：`/opt/workout/backups/20261102T023137Z-3kaTOTbW`
- TLS/Compose 检查通过。
- 仅 `web` 重建并 healthy。
- 后置检查：`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`；web after `workout-web:training-v1-20261102-211f0df8`。
- 数据计数（仅观察）：live_session 136、live_session_exercise 566、live_set 1809、account_resource 41、Flyway V8。

## 线上核验

- active-release：`/opt/workout/releases/training-v1-20261102-211f0df8`
- `workout-prod-web-1`：新镜像，health `healthy`。
- `workout-prod-server-1` / `workout-prod-db-1`：容器 ID、镜像 ID 与发布前一致，health `healthy`。
- 资产：
  - JS `index-DTUwL6rq.js` SHA-256 `f8e07ca36ac6dde100f13a563a0b41f18fadaeaecfc2c71664dbf36285755ff3`
  - CSS `index-C3iM5J6o.css` SHA-256 `39afb182bd6cf8892db6cf3fc43f9488ab96fff46d910682d1b65d26ef701212`
  - 与本地 `dist` 一致。
- 响应：
  - `/`、`/history`、`/stats`、`/templates`、`/settings`、`/manifest.webmanifest`、`/sw.js`、JS、CSS 全部 200。
  - `sw.js` 包含新 JS。
- 服务器侧 curl 通过；本机一次直连 `gtworkout.top` 出现连接重置，随后改用服务器侧验证，未作为发布失败。公网可用性以服务器 200 与容器 health 为准，仍建议用户实际打开确认网络路径。

## 未覆盖

- 未执行数据库迁移/升级、未重建 server/db、未清理旧版本。
- 未做 iOS 实机、PWA 安装态、软键盘/安全区、生产真实账号回归。
- 未做 Git commit/push。
- 数据库备份的隔离恢复/异地副本尚未执行。

## 回滚准备

- 旧 release 目录与旧 Web 镜像保留。
- 回滚只切换 web，再验证 web healthy 与 server/db ID 不变；不得执行服务器/数据库升级。
