# 2026-11-02 动作库按使用频次排序

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-b04f7043`（上一版 `training-v1-20261102-5fa0da41`）。
- 触发：用户希望动作库（全部与按部位）按过往训练频次排序，例如胸训里用得最多的杠铃卧推排最前；训练中选动作也要同一顺序。

## 改动

- `src/lib/exerciseSelection.ts`
  - 新增 `exerciseUsage(sessions)`：统计每个动作出现在多少场**已完成、非休息**的训练里；同一场重复出现只计 1 次；同时按 `exerciseId` 和动作名建索引，兼容只存了动作名的旧记录。
  - 新增 `usageOf` / `compareByUsage` / `sortExercisesByUsage`：使用次数多的在前；都没用过时按名称（再按 id）稳定排序，不再依赖创建时间。
  - `selectExercises(exercises, part, query, usage?)` 增加可选 usage 参数；不传时保持原名称排序，旧调用不受影响。
- `src/pages/Exercises.tsx`：动作库列表（全部 + 按部位，含搜索结果）改用使用频次排序；有历史时列表头显示「常用优先」。
- `src/components/ExercisePicker.tsx`：从 `useWorkspace()` 取同一份训练记录计算排序，训练中添加/替换动作、模板选动作、补录选动作、历史编辑选动作全部与动作库一致；结果计数行显示「常用优先」。
- `tests/contracts/check-exercise-selection.mjs`：新增使用频次统计（同场去重、未完成/休息日不计、旧记录按名命中）、排序与输入不可变断言。

未改数据 schema、同步、统计口径或模板自身的动作顺序（模板内顺序仍由用户拖拽决定）。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 18 个检查全部通过。
- 合成账号 + 合成记录（8 个动作、5 场训练）本地真实构建验收：
  - 动作库「全部」：杠铃卧推（5 场）→ 深蹲（4）→ 引体向上（3）→ 杠铃划船（2）→ 侧平举（1）→ 上斜哑铃卧推（1）→ 哑铃卧推（1）→ 硬拉（0，按名称兜底）。
  - 动作库「胸部」：杠铃卧推 → 上斜哑铃卧推 → 哑铃卧推；「背部」：引体向上 → 杠铃划船 → 硬拉。
  - 补录页「添加动作」选择器：胸部默认打开，顺序与动作库胸部完全一致；切「全部」与动作库全部一致。
  - 390/320 无横向溢出，无控制台报错。
- 证据：`.cache/ui-review/a-cockpit-20261102/exercise-usage/`（01–05 截图、facts.json）。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T041359Z-VW2Xudqq`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-DpQuqFs7.js` / `index-DVGiQKJv.css` 的 SHA-256 与本地 `dist` 一致（JS 含「常用优先」）；`/`、`/history`、`/stats`、`/exercises`、`/templates`、`/settings`、`/add-session` 均 200；资产 immutable、`sw.js` no-cache 且预缓存新 JS。
- 部署当下 `/`、`/history`、`/stats` 三条探测赶上 web 容器重建窗口返回 `000`，立即重试与新容器 healthy 后复测均为 200。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 未显示每个动作的具体使用次数，只用「常用优先」说明排序口径。
- 未按“最近使用”加权，也没按当前训练部位把当天部位提前；如需另议。
- 用户手机需关闭重开（或等 SW 更新）后看到新排序。
