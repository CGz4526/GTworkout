# 2026-11-04 自动休息日不补今天

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261104-6f980111`（上一版 `training-v1-20261103-027369d4`）。
- 触发：用户反馈当日还没过去就给当天加了休息日记录，要求修正。

## 改动

### `src/data/accountTraining.ts`

- `ensureAccountRestDays` 的结束日期从 `toLocalDateKey(today)` 改为 `toLocalDateKey(yesterday)`：只补到昨天，今天还没过完不提前加休息日。
- 注释同步更新，说明「今天还没过完，不提前给今天加休息日——等明天打开 App 时再补」。

未改数据库 schema、同步协议、统计口径或模板存储格式。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/rest-no-today/`）：
  - 初始只放 1 条记录（3 天前），加载首页后 DB 从 1 条变为 3 条：补齐了 2 天前、1 天前共 2 条休息日；
  - **今天没有被补**（`hasToday: false`，`todayRestCreated: false`）；
  - 无控制台报错。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：首次 SSH 连接被服务器关闭，等待 15 秒后重试成功；`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261104T123922Z-PuOiC5Bm`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-D2kb2xKP.js` / `index-CTQ4zpj7.css` 的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 之前版本已经给今天补过的休息日记录仍留在库里；本次修复只防止未来再补，不会自动删除已有的今天休息日。如果需要清理，需要手动删除或写一次性脚本。