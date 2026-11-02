# 2026-11-02 历史周条翻页与首页有氧入口

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-22214334`（上一版 `training-v1-20261102-b04f7043`）。
- 触发：① 历史页顶部七天日期只能看本周，无法回看更早的周；② 首页只有力训模板入口，找不到跑步/游泳/羽毛球/爬楼梯/爬坡；有氧常常练完再记，需要能存 1 分钟以内的记录。

## 改动

### 历史七日条可翻页

- `src/lib/week.ts`：`currentWeek(now, weekOffset)` 与 `weekTraining(sessions, now, weekOffset)` 支持按周往回翻，返回 `label`（`本周` / `10/26–11/1`）与 `current`。
- `src/components/WeekStrip.tsx`：可选翻页头 `‹ 周期 ›`，当前周禁用右箭头，点标签回到本周；不传翻页参数时（首页）保持原样。
- `src/pages/History.tsx`：周条加翻页；顶部主数字与文案跟随所看周（`10/26–11/1训练`），点某天仍跳到该日历史。
- 历史列表本身不随周条自动过滤，仍是“全部记录”，点日期才按日筛选——避免翻周时记录凭空消失。

### 首页有氧入口与短有氧记录

- `src/pages/Home.tsx`：新增「有氧」区，列出跑步/游泳/羽毛球/爬楼梯/爬坡；点开可「现在开始计时」或「记录这次有氧」。
- `src/pages/AddSession.tsx`：支持 `?aerobic=1&name=跑步`，直接落在有氧表单并预填项目名（时长默认 30 分钟），保存后进历史。
- 有氧 <1 分钟的保存门槛：`isTooShortToRecord(seconds, { aerobic: true })` 本就豁免，本批补了契约测试并用合成记录端到端验证（0.5 分钟 = 30 秒成功入库）。
- `src/pages/ActiveWorkout.tsx`：有氧结束页在账号模式下明确提示「已保存（不足 1 分钟也保留），同步完成后可在历史里改时长与距离」，不再显示可编辑但实际上禁用的输入框说明。
- `src/index.css`：周条翻页头、有氧卡片、结束页提示的样式。
- 测试：`check-week-summary.mjs` 增加周翻页断言；新增 `check-session-gate.mjs`（力量 <1 分钟拦截、时长为 0 允许、有氧短记录放行）。

未改 schema、同步协议、统计口径，也未改模板内动作顺序。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 合成记录（本周 11/2、上周 10/27 与 10/29、两周前 10/20）在真实构建上验收：
  - 历史周条：`本周`（右箭头禁用）→ `10/26–11/1`（27、29 两点，2 天 / 2 次）→ `10/19–10/25`（20 日一点）→ 点标签回到 `本周`。
  - 首页有氧：5 张卡片（跑步/游泳/羽毛球/爬楼梯/爬坡），点开有「现在开始计时 / 记录这次有氧」。
  - 点「记录这次有氧」进入 `/add-session?aerobic=1&name=跑步`，模式为有氧训练、名称跑步、时长预填 30。
  - 把时长改成 0.5 分钟保存：记录入库为有氧 30 秒（`aerobic: true`），说明 <1 分钟有氧可保存。
  - 390/320 无横向溢出，无控制台报错。
- 证据：`.cache/ui-review/a-cockpit-20261102/history-week-aerobic/`（01–06 截图、facts.json）。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T055838Z-VWHg7wHD`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-cFfSsfSD.js` / `index-BIO2iIOT.css` 的 SHA-256 与本地 `dist` 一致；CSS 含 `week-strip-head`、`aerobic-rail`，JS 含周翻页与「记录这次有氧」文案；`/`、`/history`、`/stats`、`/exercises`、`/templates`、`/settings`、`/add-session` 均 200；资产 immutable、`sw.js` no-cache 且预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 历史列表不会随周条自动只显示那一周；要按周看记录，需点周条里的某一天。
- 有氧结束后在账号模式下仍不能在结束页直接改时长（服务端要求记录同步完成后走历史修订），本次只把入口和说明写清楚。
- 首页既保留新的有氧卡片，也保留「开始训练」弹层里的有氧按钮，暂不删除旧入口。
