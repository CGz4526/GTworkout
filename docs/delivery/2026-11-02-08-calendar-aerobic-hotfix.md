# 2026-11-02 训练日历有氧标记热修

- 状态：**已发布到 gtworkout.top（仅 Web）**。
- 版本：`training-v1-20261102-d2933702`（上一版 `training-v1-20261102-211f0df8`）
- 触发：用户反馈 10/22、10/23 有有氧，但训练日历格子没有有氧标记。
- 范围：只修表现层取数与日期键；未改数据库、schema、同步协议或用户数据。

## 根因

训练日历此前只用 `session.aerobic === true` 判断有氧，而历史列表/趋势主图使用 `trainingType` 优先。账号缓存或旧导入记录如果 `trainingType='AEROBIC'`、`aerobic=false`，日历会漏掉/误判该有氧日；同时日历日期键使用未补零的本地年月日，与页面其它按日逻辑不完全一致。

## 修复

- `src/lib/calendarDays.ts` 新增 `sessionMarkerKind`：
  - 显式 `trainingType` 优先（AEROBIC / STRENGTH / REST）；
  - 旧记录回退到 `aerobic` 标志；
  - 最后保留“无开始时间且无动作=休息”的旧启发式。
- `Stats.tsx`：
  - 日历逐日分类改用 `sessionMarkerKind`；
  - 日期键改用 `localDateKeyOf`/`toLocalDateKey`，避免本地日期与未补零键混用；
  - 有氧汇总、力量容量、部位统计也改为类型分类，避免同类漏计。
- `trainingFrequency.ts` 同步使用 `sessionMarkerKind`，六周频率不再漏掉显式 AEROBIC、但旧 `aerobic` 标志为 false 的记录。

## 验证

- `npm run build`、`npm run lint` 通过；18 个契约全部通过。
- `check-calendar-days` 增加 5 个 marker 断言：AEROBIC+false、STRENGTH+true、REST、legacy aerobic、legacy 空休息。
- `check-training-frequency` 增加“显式 AEROBIC false/STRENGTH true”同日测试。
- 隔离合成记录：10/22 力量+有氧、10/23 有氧、10/21 休息；切到 2026年10月：
  - 10/22 `calendar-mixed`，标记 `calendar-mixed-mark`；
  - 10/23 `calendar-aerobic`，标记 `calendar-aerobic-mark`；
  - 390/320 深浅截图无横向溢出。
- 截图：`.cache/ui-review/a-cockpit-20261102/calendar-fix/04-calendar-aerobic-390-dark.png`、`05-...light.png`、`06-...320-dark.png`。

## 发布

- 新 Web 镜像 `workout-web:training-v1-20261102-d2933702`，线上 JS `index-Aru5oFfv.js`（SHA-256 `24a9ce0d...73dbc8`），CSS `index-C3iM5J6o.css` 不变。
- 发布前备份：`/opt/workout/backups/20261102T025148Z-Rsp1pepk`。
- server/db 容器 ID/镜像未变，web healthy；`/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、JS/CSS 全部 200；sw 含新 JS。
- 发布证据：`.cache/server-release/training-v1-20261102-d2933702/`。

## 用户下一步

1. 完全关闭 gtworkout.top 的 PWA/主屏幕图标再重新打开，避免旧缓存 JS。
2. 进入 **趋势 → 训练日历 · 四态**，切到 10 月，确认 10/22、10/23 的有氧角标。
3. 若仍缺失，请补充：是四态日历还是 3 月点阵、记录时间/来源（本机旧数据/账号），以便继续核对具体记录。

未执行 schema 迁移、server/db 重建、数据删除或 Git commit/push。
