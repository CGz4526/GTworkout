# 2026-11-02 A 驾驶舱前端生产发布

- 状态：**已发布到 gtworkout.top（仅 Web）**。
- 发布版本：`training-v1-20261102-211f0df8`
- 上一版本：`training-v1-20261102-7a58c611`
- 范围：B1–B5 A「训练驾驶舱」前端 Web；**未重建 server/db、未执行 schema 迁移、未导入/删除真实数据、未调用真实模型**。
- 用户授权：本轮明确“允许发布”。

## 发布内容

- 今日/历史/趋势/我的四个主入口与 A 令牌/壳。
- 训练驾驶舱、休息条、总结、短训练未记录页。
- 紧凑历史三行卡、类型/日期筛选、滑动与删除确认。
- 日期×力训/有氧/休息三行趋势、自然周/月/近三月、四态月历、六周频率、体重和更多分析。
- 模板/模板详情、动作库、我的/导入/推送/云入口、补录、自由训练。

## 发布过程

1. `prepare-web-revision.ps1` 构建新 Web 镜像，沿用已校验的 server/db 基线镜像；生成增量 Web 包。
2. `check-server-package.ps1` 使用合成 TLS、隔离容器检查 Nginx/路由/只读根文件系统，30 项通过。
3. `stage-server-release.ps1 -AllowExistingProduction` 上传并 `sha256sum -c`；仅 stage，不启动应用。
4. 服务器 `approved-web-update.sh`：
   - 校验 active-release = 上一版本、payload/SHA；
   - `backup-server.sh` 成功：`/opt/workout/backups/20261102T023137Z-3kaTOTbW`；
   - 校验 TLS/Compose；
   - 仅 `up -d --no-deps web`；
   - 验证 server/db 容器 ID/镜像不变、web healthy；
   - 最后写入新 active-release。

## 结果

- 新 Web 容器：`workout-prod-web-1`，镜像 `workout-web:training-v1-20261102-211f0df8`，health `healthy`。
- server/db 容器 ID 与发布前完全一致：
  - server `0f980556...` / `workout-server:training-v1-20261031-0b6f7e29`
  - db `6793a828...` / `workout-postgres:training-v1-20261030-b74c9f21`
- 新资产：
  - JS `index-DTUwL6rq.js`，SHA-256 `f8e07ca3...55ff3`
  - CSS `index-C3iM5J6o.css`，SHA-256 `39afb182...01212`
  - 与本地 `dist` 逐字节一致；`sw.js` 包含新 JS。
- 线上 `/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、JS、CSS 均 200；SW 含新 JS。
- 发布后观察数据计数：live_session 136、live_session_exercise 566、live_set 1809、account_resource 41、Flyway V8；仅记录，不是数据变更。

## 回滚

- 旧 Web 镜像和 `/opt/workout/releases/training-v1-20261102-7a58c611` 仍保留，未清理。
- 如需回滚，只切换 web 到旧 release 的 `release-images.sh`/compose，重新验证 web healthy 与 server/db ID 不变，再写回 active-release；不要执行 server/db 升级或迁移。
- 数据库逻辑备份：`/opt/workout/backups/20261102T023137Z-3kaTOTbW`；恢复需单独演练/授权。

## 未做

- 未执行服务器/数据库升级、迁移、删除、清理旧版本。
- 未执行 Git commit/push。
- iOS 实机、PWA 安装态、软键盘/安全区未测；用户需关闭/重开页面或等 PWA 更新。
- 生产真实账号/真实训练数据未用于本轮验收。

## 证据

- `.cache/server-release/training-v1-20261102-211f0df8/`：
  - `release.json`、`SHA256SUMS`、`server-stage.json`、`server-stage.log`
  - `approved-web-update.sh`、`approved-web-update.log`
  - `post-deploy-server.log`、`release-verify.json`
- 公网：`https://gtworkout.top/`
