# 第 24 批：历史卡片去掉部位标签（仅 web）

- 发布版本：`training-v1-20261101-b931bf5c`
- 上一版本：`training-v1-20261101-492ef281`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server `0f980556…`、db `6793a828…` 的容器 ID 与镜像发布前后完全一致，schema 仍 V8。
- 备份：`/opt/workout/backups/20261101T144346Z-wmfoMCcT`
- 源码快照：`.cache/ui-review/history-badge-20261101/source-manifest.txt`（89 个构建输入）

## 需求

> 把历史里面，每个历史顶部部位相关的标签去掉（比如二头.三头）。

## 改动

1. `src/components/HistoryCard.tsx`：删掉卡片顶部的部位药丸（图标 + 「背部 · 胸部」+ `+N`），以及只服务于它的 `parts` prop。
2. `src/pages/History.tsx`：删掉为药丸计算部位的 `getBodyParts()`（含关键词补充部位表）与 `allExercises` 取值；`HistoryCard` 调用去掉 `parts`。
   - 该逻辑原文（约 43 行）保留在 `.cache/ui-review/history-badge-20261101/removed-body-part-helper.md`，将来要恢复部位信息可直接取用。
3. `src/index.css`：删除 `.history-part-badge` 三条规则。

保留的行为：

- 顶部右侧仍显示训练时间（「22:40」）。
- 有氧 / 休息仍显示「有氧」「休息」类型标签——不看标题分不出类型，这部分不是部位标签。
- 卡片的类型边框、指标行、体重/照片/饮食页脚、左右滑手势全部不变。
- 力量卡片的顶部左侧现在为空，只有时间；不额外补「力量」二字，避免又加一层噪音。

## 验证

- `npm run build`、`npm run lint`：0 问题（`noUnusedLocals/noUnusedParameters` 下删除后仍然干净）。
- `tests/contracts/check-*.mjs`：**16/16**。
- 隔离合成环境 `.cache/ui-review/history-badge-20261101/check.cjs`：**8/8**——页面无 `.history-part-badge`、卡片文字不含任何部位名、标题与指标仍在、时间仍在、强度卡片不再显示类型标签、320px 无横向溢出、无未捕获异常。
- 构建产物里 `.history-part-badge` 命中数 **0**。
- 隔离包检查 30 项通过；暂存 `sha256sum -c` 与镜像 ID 核对通过。
- 部署：`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`。
- 公网：`index-lEStEMY2.js` / `index-BK20TYVl.css` 与本地构建 sha256 一致；`sw.js` 预缓存同一组资源；`/` `/history` `/stats` `/settings` `/templates`、SPA 深链 200，`/actuator/health` 404，`/api/status` 200。
- 数据计数（发布后）：135 训练 / 561 动作记录 / 1803 组 / 41 资源，V8。

## 回滚

`/opt/workout/releases/training-v1-20261101-492ef281` 与镜像 `workout-web:training-v1-20261101-492ef281` 保留：`active-release` 指回该目录，再 `up -d --no-deps web`。

## 下一步

按用户选择，历史与训练页的视觉改版先出方案与原型：`docs/history-training-visual-plan.md`、`.cache/ui-review/history-training-redesign-20261101/prototype.html`。**尚未实施、尚未发布**。
