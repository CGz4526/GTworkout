# 2026-11-02 趋势周/月/三月翻页

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-5fa0da41`（上一版 `training-v1-20261102-42bb5205`）。
- 触发：用户反馈趋势的“1周 / 1月”只能看当前周/月，无法回看过去的周/月，希望像训练日历一样左右翻。

## 改动

- `src/lib/trendBitmap.ts`
  - `buildTrend(sessions, range, now, offset = 0)` 增加翻页参数：`1w` 按自然周往回翻、`1m` 按自然月、`3m` 按连续三个月块往回翻。
  - 返回新增 `period: { label, current }`：当前周期沿用「本周 / 本月 / 近3月」，历史周期显示 `10/26–11/1`、`10月`、`6月–8月`；跨年时月份带年份（`2025年11月`）。
  - 分区标题同步：历史周的段标题也改为日期区间，跨年月份补年份。
- `src/pages/Stats.tsx`
  - 新增 `periodOffset` 状态；切换 1周/1月/3月 时归零。
  - 主图卡片新增周期头：`‹ 周期 ›`，右箭头在当前周期禁用，点中间标签回到当前周期。
  - 顶部主数字标签跟随周期（`10月训练天数`）；日期选择器 `min/max` 限定在当周期内。
  - 翻到历史周期时，默认选中该周期**最近一个有记录的日子**，而不是空白的 1 号；没有记录则回到周期最后一天。
- `src/index.css`：新增 `.trend-period-head` 样式，复用 44px 触控尺寸。
- `tests/contracts/check-trend-bitmap.mjs`：新增周/月/三月翻页、周期标签、跨年月份与跨年周断言。

统计口径未变：主图仍按自然周/自然月计数；六周频率、体重、容量、部位仍沿用原滚动 cutoff（体重区已有说明）。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 18 个检查全部通过。
- 合成账号 + 合成记录的本地真实构建验收（无真实后端/真实数据）：
  - 1周：`本周` → 翻页到 `10/26–11/1`，上周 3 天（10/27 力训、10/29 有氧、11/1 力训）正常点亮；右箭头回当前后禁用。
  - 1月：`本月` → 翻页到 `10月`，4 天（10/3、10/15、10/27、10/29）正常点亮；日期范围 `2026-10-01…10-31`。
  - 3月：`近3月`（9–11月）→ 翻页到 `6月–8月`，7/10 点亮。
  - 切换范围会把翻页归零；历史周期默认选中最近有记录的日期。
  - 390/320、深/浅色无横向溢出，无控制台报错。
- 证据：`.cache/ui-review/a-cockpit-20261102/trend-period/`（01–06 截图、facts.json）。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T035919Z-1hCokfqc`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-Bw_Qv0rU.js` / `index-DVGiQKJv.css` 的 SHA-256 与本地 `dist` 一致；CSS 含 `trend-period-head`，JS 含周期控件文案；`/`、`/history`、`/stats`、`/templates`、`/settings`、`/add-session` 均 200；资产 immutable、`sw.js` no-cache 且预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 六周频率、体重、容量、部位仍是当前滚动范围，不随主图翻页；如需一起翻页要另行确认口径。
- 用户手机需关闭重开（或等 SW 更新）后看到新周期控件。
