# 2026-11-02 模板热身组、键盘遮挡与已完成组常驻

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-09216111`（上一版 `training-v1-20261102-068d65be`）。
- 触发：用户三条反馈——① 训练模板预览看不到热身组相关；② 训练中改重量时所有动作都默认弹数字键盘，且键盘把输入行/横线挡住；③ 每个动作做完的组（重量×次数）希望能一直显示在动作下面，方便增删。

## 改动

### 1. 模板预览的热身组

- `src/pages/TemplateDetail.tsx`：字段顺序改为「工作组 → 次数 → 组间歇 → 热身组」，热身组不再排在组间歇前面被挤到卡片底部；顶部统计改为「动作 / 热身组 / 工作组」，标签不再是缩写「热身」。
- 数据上没有「预览就看不到热身组」的分支：`effectiveWarmupSets` 一直有渲染，本次实测确认每个动作卡片都会显示「热身组」行与当前值（如 1 / 0）。如果你之前看到的是**另一个页面**（例如首页模板卡），请指出，那是另一处要补的展示。

### 2. 数字键盘弹出后被遮挡

- `src/lib/motion.ts` 新增 `useKeyboardViewport`：监听 `window.visualViewport`，把可见视口高度写入 `--app-viewport-height`，并在可见视口比布局视口矮 120px 以上时给 `<html>` 加 `has-soft-keyboard`。
  - iOS 弹键盘只缩「可见视口」，`position: fixed` 的底部浮层仍按布局视口定位，所以旧版整块面板会被键盘盖住、连输入框下面的横线也看不到。
- `src/App.tsx` 在布局层调用该 hook。
- `src/index.css`：`.motion-portal-layer`、`.numeric-editor` 的高度上限改为跟随 `--app-viewport-height`；键盘模式下面板自身再留出安全区，输入区高度用 `clamp()` 在键盘弹出时自动压缩。浮层始终贴在键盘上沿，输入行、「完成」与「滚轮」切换都留在屏幕内。
- `src/components/NumberWheel.tsx`：键盘模式容器加 `numeric-editor-keyboard` 类，便于按键盘状态压缩高度。

### 3. 已完成组常驻展示

- `src/pages/ActiveWorkout.tsx`：组轨道下面新增「已完成 N 组 · 最近 60kg × 8」区块，按组列出全部已完成组：
  - 热身组显示「热」并带虚线边框，正式组按「第几组」编号；
  - 每行显示 `重量 kg × 次数 次`；点击该行跳到对应组继续编辑；
  - 每行右侧有删除按钮，直接删掉这一组（复用既有 `removeGroup`，保留至少一组由既有逻辑处理）；
  - 训练结束后隐藏删除按钮，只保留回看。
- `src/index.css`：新增 `.done-sets`、`.done-set`、`.done-set-delete` 等样式，沿用现有令牌，深/浅色均可见。

未改数据库 schema、同步协议、组语义（有效组/热身组判定）、模板存储格式或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/template-warmup-done-sets/`）：
  - 模板预览：两个动作卡片都含「热身组」行（1 / 0），顶部为「2 动作 / 1 热身组 / 6 工作组」，无横向溢出；
  - 训练页：已完成 3 组（热 40kg×10、1 60kg×8、2 60kg×8），表头「已完成 3 组 · 最近 60kg × 8」，3 个删除按钮；
  - 键盘浮层：输入框为 `type=text`、`inputmode=decimal`、`pattern` 正确且已聚焦；把可见视口压到 390×420（模拟软键盘占掉一半）后，面板底边贴合 420，输入行 249–293、「完成」按钮 193–237 均在屏内（`inputVisible`/`doneVisible` 均为 true）；
  - 无控制台报错，390 宽度无横向溢出。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。首次执行时本机 Docker Desktop 引擎未运行（`com.docker.service` Stopped），启动已安装的 Docker Desktop 后重跑；未安装或修改任何软件与配置。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T085836Z-ztebsXiI`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-D5LpnWNn.js` / `index-DwE1oGs3.css` 的 SHA-256 与本地 `dist` 一致；bundle 内含「已完成」与 `--app-viewport-height`；`/`、`/history`、`/stats`、`/templates`、`/exercises`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- 训练页改重量时**默认弹键盘**是有意为之的既有行为（`keyboardWeightPreferred`：杠铃/哑铃/深蹲/硬拉/卧推等自由重量默认键盘，器械/绳索默认滚轮）。本批没有改这个默认；如果希望一律先出滚轮，需要你确认，我再调整（浮动面板里仍有「滚轮 / 键盘」切换）。
- 键盘遮挡的修复依赖 `visualViewport`；iOS Safari 16+、Android Chrome 均支持。headless 浏览器只能模拟视口变化，真机键盘形态仍需实机确认。
- 训练页的「已完成组」只列当前动作；切换动作后随当前动作变化。