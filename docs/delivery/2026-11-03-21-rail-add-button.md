# 2026-11-03 添加动作移到动作切换条最右侧

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261103-1805a8c6`（上一版 `training-v1-20261103-f6619486`）。
- 触发：用户要求把「添加动作」从动作名下方的快捷按钮区移到动作切换条（ExerciseRail）的最右侧，右滑到底即可触达。

## 改动

### `src/components/ExerciseRail.tsx`

- 新增可选 `onAdd` prop；当传入时，在动作列表末尾渲染一个虚线边框的「+ 添加」按钮（`.exercise-rail-add`）。
- 按钮使用 `Plus` 图标 + 「添加」文案，与其他动作卡片同高同圆角，但用虚线边框和主题色区分。

### `src/pages/ActiveWorkout.tsx`

- `<ExerciseRail>` 调用处传入 `onAdd={() => { setReplacingExercise(null); setSelectingExercise(true) }}`，点击直接打开动作选择器。
- 动作名下方的 `.lift-exercise-actions` 区域移除「添加动作」按钮，只保留「移除动作」。

### `src/index.css`

- 新增 `.exercise-rail-add` 样式：虚线边框、主题色文字，与既有动作卡片视觉一致但可区分。

未改数据库 schema、同步协议、组语义、模板存储格式或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/rail-add-button/`）：
  - 动作切换条共 4 项：3 个动作 + 1 个「添加」按钮；
  - 「添加」按钮位于最右侧（`addIsLast: true`），虚线边框（`addHasDashedBorder: true`）；
  - 动作名下方快捷按钮区只有「移除动作」，无「添加动作」；
  - 无横向溢出，无控制台报错。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T174307Z-xBDA3cqf`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-mTTHe7Xn.js` / `index-LJLKqqvU.css` 的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 动作切换条的「添加」按钮始终可见（即使只有一个动作）；如果希望只在多动作时才显示，可以加条件。
- 有氧训练页面不受影响（不渲染 ExerciseRail）。