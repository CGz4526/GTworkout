# 2026-11-02 趋势主图去掉「休息」行

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-5e410929`（上一版 `training-v1-20261102-0992efea`）。
- 触发：用户要求趋势顶部点阵去掉第三行「休息」，力训和有氧都不亮就代表休息。

## 改动

- `src/components/BitmapGrid.tsx`：点阵只保留「力训 / 有氧」两行，去掉「休息」行的渲染与 `is-rest` 样式。
- `src/pages/Stats.tsx`：说明文案改为「两行都不亮就是休息（或没有记录）」；图例去掉「休息」，保留力训 / 有氧 / 未记录 / 未来。
- `src/index.css`：删除不再使用的 `.trend-pixel.is-rest.is-on` 和 `.trend-legend i.is-rest`。

未改数据与统计口径：`TrendDay.rest`、`trendDayLabels`（当天摘要仍会区分「休息」和「未记录」）、六周频率图的休息堆叠段、月历四态都保持原样。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号实测（`.cache/ui-review/a-cockpit-20261102/bitmap-two-rows/`）：
  - 行标签为「日期 / 力训 / 有氧」，DOM 中已无「休息」行；
  - 图例为「力训 / 有氧 / 未记录 / 未来」；
  - 10/26 力量、10/28 有氧正常点亮，10/27 是显式休息日（两行都不亮）；
  - 390 深/浅色无横向溢出，无控制台报错。
- 截图：`01-trend-two-rows-390-dark.png`、`02-trend-two-rows-390-light.png`。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T062628Z-6vqXZBxY`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-RwJhilLZ.js` / `index-CUEqQTzB.css` 的 SHA-256 与本地 `dist` 一致，JS 含「两行都不亮」文案；`/`、`/history`、`/stats`、`/exercises`、`/templates`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 显式记录的休息日与「没有任何记录的日子」在主图上看起来一样；当天摘要和月历仍能区分。
- 六周频率图仍保留「休息」堆叠段（统计口径未变）。
