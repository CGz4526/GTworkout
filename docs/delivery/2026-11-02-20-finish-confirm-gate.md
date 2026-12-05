# 2026-11-02 结束训练确认弹层防误触

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261103-f6619486`（上一版 `training-v1-20261102-34f76e99`）。
- 触发：用户反馈结束训练时只有「结束并保存」和「取消」，没有「取消训练」选项；但万一点错「放弃」整场数据就丢了，应该只允许不足 1 分钟的训练取消记录。

## 改动

### `src/pages/ActiveWorkout.tsx`

1. **`abandonWorkout` 加门槛**：调用前先算当前训练时长，如果 ≥ 60 秒（且非有氧），直接拒绝并提示「训练已超过 1 分钟，无法取消。请点『结束并保存』写入历史记录。」，不执行删除。
2. **结束确认弹层条件渲染**：`choices` 数组中「取消本次训练」按钮只在 `elapsed < MIN_SESSION_SECONDS && !isAerobic` 时才出现。超过 1 分钟的力量训练弹层只有「结束并保存」+「继续训练」（原「取消」改名为更明确的「继续训练」）。
3. **导入 `MIN_SESSION_SECONDS`**：从 `../lib/session` 引入常量，与 `isTooShortToRecord` 共用同一阈值。

### 未改动的部分

- `isTooShortToRecord` 逻辑不变：duration > 0 且 < 60 秒的力量训练在 `finishWorkout` 里仍会被丢弃（走 `discardedSeconds` 说明页）。
- 有氧训练不受影响：`isTooShortToRecord` 对有氧豁免，但结束确认弹层也不显示「取消本次训练」（因为 `!isAerobic` 条件）。
- 底部 dock 的「结束训练」按钮、顶栏的「✕」按钮行为不变，都触发同一个确认弹层。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/finish-confirm-gate/`）：
  - **长训练（10:02）**：弹层按钮为「结束并保存」「继续训练」，无「取消本次训练」；
  - **短训练（0:35）**：弹层按钮为「结束并保存」「取消本次训练（不足 1 分钟，不写入历史）」「继续训练」；
  - 无横向溢出，无控制台报错。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T172251Z-Dl5pTzng`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-DMGgt5ly.js` / `index-ChRN4N7d.css` 的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 「继续训练」是原「取消」按钮的改名，语义更明确（点错不会丢数据，只是回到训练页）。如果需要保留「取消」文案，可以改回。
- 有氧训练即使不足 1 分钟也不显示「取消本次训练」，因为 `isTooShortToRecord` 对有氧豁免（有氧短记录是合法的）。如果希望有氧也能取消，需要调整条件。