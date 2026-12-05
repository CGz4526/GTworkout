# 2026-11-03 训练页拖拽排序、全部组列表与增删组重设计

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261103-1e2a9c62`（上一版 `training-v1-20261103-139b1d98`）。
- 触发：用户以 iPhone 端体验一次训练后反馈三个问题——① 动作横条无法拖拽改变顺序；② 「已完成 N 组」应改为显示全部组，当前组高亮；③ 增删组操作不方便，需要重新设计。

## 改动

### 1. 动作切换条拖拽排序

- `src/components/ExerciseRail.tsx`：新增 `onReorder` prop。长按（400ms）任意动作卡片触发拖拽态，横向移动改变顺序，松手提交。拖拽时当前卡片跟随手指平移，其余卡片让位动画。普通点击仍为选择动作。
- `src/pages/ActiveWorkout.tsx`：传入 `onReorder` 回调，执行数组 splice 并同步更新 `focusedExercise`。
- `src/index.css`：新增 `.exercise-rail.is-dragging`（overflow visible）和 `.exercise-rail-item.is-dragging`（阴影 + 半透明）样式。

### 2. 全部组列表替代已完成组

- `src/pages/ActiveWorkout.tsx`：
  - 将 `doneSetRows`（只含已完成组）替换为 `allSetRows`（包含所有组，含未完成）。
  - 表头从「已完成 N 组 · 最近 X kg × Y」改为「N 组 · M 已完成」。
  - 每行显示重量×次数，已完成的右侧有粉色圆点标记，当前选中的组整行高亮（`.is-active`）。
  - 未完成的组也可见可点击编辑，不再隐藏。
- `src/index.css`：将 `.done-sets` / `.done-set` 系列样式替换为 `.all-sets` / `.all-set` 系列，新增 `.all-set-check`（完成圆点）、`.all-set.is-done` 样式。

### 3. 增删组交互重设计

- **删除**：每组行右侧直接放删除按钮（垃圾桶图标），不再需要先在组轨道选中再点底部「删除本组」。底部 `lift-actions` 移除「删除本组」按钮，只保留「备注」。
- **添加**：全部组列表底部固定一个虚线「+ 加一组」按钮，点击直接追加并选中新组。组轨道的「+」按钮保留作为快捷入口。
- **删除确认**：已有数据（completed / weight / rpe）的组删除时仍弹确认框；空组直接删除。至少保留一组的限制不变。
- 移除了不再使用的 `removeSelectedSet` 函数。

未改数据库 schema、同步协议、组语义、模板存储格式或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/rail-drag-all-sets/`）：
  - 全部组列表：4 组（热 40kg×10、1 60kg×8、2 60kg×8、3 60kg×8），表头「4 组 · 2 已完成」，第 2 组高亮（当前选中），4 个删除按钮，底部有「+ 加一组」；
  - 旧的 `.done-sets` 和底部「删除本组」按钮均不存在；
  - 动作切换条：3 个动作 + 1 个添加按钮，DOM 结构正确；
  - 无横向溢出，无控制台报错。
- 拖拽排序在 headless 浏览器中无法模拟长按手势，仅验证了 DOM 结构和回调接入；实机长按效果需 iPhone 确认。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261103T142119Z-GDEg0UJZ`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index--XVjnjTD.js` / `index-Cs6CCCDs.css` 的 SHA-256 与本地 `dist` 一致；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。
- 「+ 加一组」按钮改为全宽（与组行等宽），高度 40px 对齐。

## 未做 / 待确认

- 拖拽排序的长按阈值固定 400ms，移动阈值 8px；如果实机手感不对可以调整。
- 全部组列表中未完成的组显示「—」占位，点击后可编辑；如果需要更明显的「未填」提示可以加样式。
- 组轨道（set-rail）和全部组列表功能有重叠，后续可以考虑合并或隐藏其中一个。