# 2026-11-02 训练日历同日有氧角标修复上线

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-42bb5205`（上一版 `training-v1-20261102-375c7ada`）。
- 触发：用户反馈趋势的四态训练日历里“有很多有氧记录没有角标”。

## 原因

同一本地日期既有力量又有有氧时，单元格是 `calendar-mixed`，并且会渲染 `<span class="calendar-mixed-mark">`；但 `src/index.css` 从未给这个 class 写过样式，元素是 0×0 的隐形 span。结果：纯有氧日有左上角角标，有氧+力量的日子只剩力量边框，有氧角标消失（例如 10/22）。

## 改动

- `src/lib/calendarDays.ts`：新增 `calendarMarks(status)` 与 `CALENDAR_MARK_CLASS`。有氧日始终先画有氧角标，同日再补力量角标，不让力量边框“吃掉”有氧标记。
- `src/pages/Stats.tsx`：月历格子改为按 `calendarMarks` 渲染；图例补“左上角：有氧 / 右下角：同日力训”。
- `src/index.css`：新增 `calendar-mixed-strength-mark`（右下角力量三角）和图例色块；`calendar-aerobic-mark` 保持左上角三角。
- `tests/contracts/check-calendar-days.mjs`：新增 6 项角标/样式断言，防止“元素在、样式没了”复发。

未改分类口径、统计口径、数据 schema、同步协议或已有记录。

## 验证

- `npm run build`、`npm run lint` 通过；`check-calendar-days`、`check-training-frequency`、`check-trend-bitmap` 通过。
- 合成账号 + 合成记录的本地真实构建验收（无真实后端、无真实数据）：
  - 10/22（力量+有氧）：`calendar-mixed`，有氧角标 13×13 + 力量角标 10×10；
  - 10/23、10/10（旧记录仅 `aerobic` 标志）：仅有有氧角标；
  - 10/21 休息日咖啡标；11/2（今天，同日双类型）双角标；
  - 390/320、深/浅色均无横向溢出，无控制台报错。
- 证据：`.cache/ui-review/a-cockpit-20261102/calendar-mixed/`（01–05 截图、facts.json）。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T034331Z-r6rHBRHL`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入 active-release。
- 线上 `index-CglEhBNO.js` / `index-BUN04OOG.css` 的 SHA-256 与本地 `dist` 一致；CSS 含 `calendar-mixed-strength-mark`；`/`、`/history`、`/stats`、`/templates`、`/settings`、`/add-session` 均 200；资产 immutable、`sw.js` no-cache 且预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 限制

- 线上验收以资产/容器/路由与本地合成渲染为准，没有读取用户真实账号数据；用户手机上需关闭重开（或等 SW 更新）后看到新角标。
- 极旧记录若既无 `trainingType` 也无 `aerobic` 标志（且无距离），仍无法可靠推断为有氧，本次未凭空猜测。

## 回滚

- 旧 release `375c7ada` 与镜像保留；回滚只切回 web，不动 server/db。
