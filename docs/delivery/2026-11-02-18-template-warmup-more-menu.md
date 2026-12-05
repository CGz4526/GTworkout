# 2026-11-02 模板预览去热身组与训练更多菜单精简

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-34f76e99`（上一版 `training-v1-20261102-09216111`）。
- 触发：用户要求① 模板预览去掉热身组；② 训练中「更多」菜单太繁杂，只保留最基本的功能。

## 改动

### 1. 模板预览去热身组

- `src/pages/TemplateDetail.tsx`：
  - 顶部统计从「动作 / 热身组 / 工作组」改为「动作 / 工作组」；
  - 每个动作卡片的字段区移除「热身组」步进器（`CountStepper`），只保留「工作组 → 次数 → 组间歇」；
  - 删除不再使用的 `effectiveWarmupSets`、`CountStepper`、`setWarmup`、`MAX_WARMUP_SETS` 引用。
- 热身组的**数据逻辑不变**：`templateWorkout.ts` 的 `recordsFromTemplate` 仍按 `defaultWarmupSets`（深蹲/硬拉/卧推默认 1 组，其余 0）在开始训练时自动铺热身组；只是模板预览页不再展示和编辑这个值。

### 2. 训练更多菜单精简

- `src/pages/ActiveWorkout.tsx`：「更多」弹层从 6 项精简为 4 项：
  - 保留：添加动作、替换当前动作、移除当前动作、结束训练；
  - 移除：调整动作顺序、训练备注。
- 动作排序面板（`reorderOpen`）和备注区（`notesOpen`）的代码与状态仍保留在组件中，只是不再有入口触达；后续如果需要恢复，加回按钮即可。

未改数据库 schema、同步协议、组语义、模板存储格式或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 镜像内 `index-C8kr4hQd.js` / `index-DwE1oGs3.css` 与本地 `dist` 哈希完全一致。
- 服务器先做数据库逻辑备份 `/opt/workout/backups/20261102T090746Z-9A0Rht81`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，仍 V8。
- 线上 `/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 热身组在模板预览页不可见也不可编辑，但开始训练后仍会按动作名自动铺（深蹲/硬拉/卧推 1 组）。如果希望彻底取消自动热身组，需要改 `templateWorkout.ts` 的 `defaultWarmupSets` 返回 0，请确认。
- 「调整动作顺序」和「训练备注」只是隐藏了入口，代码仍在；如果需要彻底删除这些功能，请确认。