# 2026-11-02 体重曲线按真实日期间距

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-068d65be`（上一版 `training-v1-20261102-5e410929`）。
- 触发：用户希望体重趋势图两个点之间的横向距离按真实日期间隔，而不是每个点等距。

## 改动

- `src/pages/Stats.tsx`
  - 体重数据点改为带本地日期时间戳 `ts`（按 `localNoonOf(dateKey)`，避免时区跨天），并按时间升序。
  - X 轴从「按标签的类目轴」改为 `type="number"` 的时间轴：`dataKey="ts"`、`domain={[min-pad, max+pad]}`、`ticks` 为数据首尾之间等距的 5 个时间点，`tickFormatter` 显示 `M/D`；同一天的体重仍只保留一条。
  - Tooltip 的标题按时间戳格式化为 `M/D`；单点时 domain 留半天余量，避免轴塌缩。
  - 顺手修掉同一图表的 Y 轴标签裁切：去掉 `unit="kg"` 并把左边距从 `-24` 改为 `0`，之前「70.6 / 71.4 …」被挤到画布外只剩 `kg`（旧问题，非本批引入）；单位仍在 Tooltip 与「首次/最近/变化」摘要里。
- 未改数据来源、滚动范围口径、去重规则或统计语义。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号：体重记为 10/01、10/02、10/03、10/20、11/02（其余日期无记录）。真实构建上测量 5 个点的 x 坐标：
  - 相邻像素间隔 `8 / 8 / 135.3 / 103.5`，对应间隔 `1 / 1 / 17 / 13` 天，折算约 `8 px/天`，说明间距与真实天数成正比；
  - X 轴刻度为 `10/1、10/9、10/17、10/25、11/2`（按时间等距，不是按数据点等距）；
  - Y 轴标签 `70.6 / 71.4 / 72.2 / 73 / 73.8` 完整可见；
  - 390 深/浅色无横向溢出、无控制台报错。
- 截图：`.cache/ui-review/a-cockpit-20261102/weight-time-axis/01-weight-time-axis-390-dark.png`、`02-weight-time-axis-390-light.png`；原始测量在 `facts.json`。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T064149Z-2JjAq8iu`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-DOb8ynwJ.js`（CSS 本批未变）的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/exercises`、`/templates`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 同一天有多条体重（或训练体重与每日体重）时仍只保留一条，沿用原来的覆盖规则。
- 容量柱状图仍按范围分桶，不受本次改动影响。
