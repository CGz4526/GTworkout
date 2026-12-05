# 2026-11-03 休息倒计时全屏页面

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261103-027369d4`（上一版 `training-v1-20261103-1e2a9c62`）。
- 触发：用户要求休息时的倒计时 UI 做成全屏但可返回的界面——全屏倒计时页面，可以退出到训练界面，也可以再回到全屏休息页面。同批还包含垃圾桶图标内嵌到组行方框内、与加一组按钮边界对齐。

## 改动

### `src/components/RestPanel.tsx`

完全重写为双态组件：

1. **全屏态**（默认）：`position: fixed; inset: 0; z-index: 70`，覆盖整个视口。
   - 顶栏：左箭头「返回训练页」+ 标题「组间休息」+ 右侧「跳过」。
   - 中央：96px 大号倒计时数字 + 「休息一下，准备下一组」提示。
   - 底部：三个调整按钮（−30s / +30s / +60s）+ 后台提醒状态 + 全宽「结束休息，继续训练」主按钮。
2. **最小化态**：点左上角返回后，全屏消失，底部出现紧凑休息条（`.lift-rest-mini`），显示「休息 0:42」+ 「结束休息」按钮。点击计时器区域可重新展开全屏。
3. 新增 `onSkip` prop，由父组件传入 `skipRest`。
4. 内部用 `useState(false)` 管理 `minimized` 状态，不依赖外部路由或全局状态。

### `src/pages/ActiveWorkout.tsx`

- `<RestPanel>` 调用处新增 `onSkip={skipRest}` prop。

### `src/index.css`

- 新增 `.rest-fullscreen`、`.rest-fs-header`、`.rest-fs-body`、`.rest-fs-timer`、`.rest-fs-controls`、`.rest-fs-adjust`、`.rest-fs-end`、`.rest-fs-note` 等全屏样式。
- 新增 `.lift-rest-mini`、`.lift-rest-mini-timer`、`.lift-rest-mini-skip` 最小化条样式。
- 旧的 `.lift-rest` 系列样式保留（OngoingRest 组件仍在使用）。

未改数据库 schema、同步协议、休息计时逻辑或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/rest-fullscreen/`）：
  - 全屏态：倒计时 0:42，返回按钮、跳过按钮、结束按钮、3 个调整按钮均存在；
  - 点返回 → 最小化条出现，全屏消失，迷你条显示 0:42 + 结束休息按钮；
  - 点迷你条计时器 → 全屏恢复，迷你条消失；
  - 无横向溢出，无控制台报错。
- 垃圾桶图标内嵌到组行方框内部右侧（`.all-set-delete-inline`），带小方框边框；组行左右边界与「+ 加一组」按钮完全对齐（实测差 < 2px）。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261103T150408Z-N9suP5ff`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-DOVclNo2.js` / `index-CTQ4zpj7.css` 的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 全屏休息页没有入场/退场动画（直接切换），如果需要可以加 fade/slide。
- 最小化条的位置固定在底部 dock 上方，如果训练页内容很长可能会被遮挡；目前 z-index 35 低于 dock 的 36，dock 始终可见。