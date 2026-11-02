# 第 25 批：暖色视觉改版（历史 + 训练，全局配色）

- 发布版本：`training-v1-20261101-8f1a7343`
- 上一版本：`training-v1-20261101-b931bf5c`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server `0f980556…`、db `6793a828…` 容器 ID 与镜像发布前后完全一致，schema 仍 V8。
- 备份：`/opt/workout/backups/20261101T145824Z-vWMpE9eV`
- 源码快照：`.cache/ui-review/history-training-redesign-20261101/source-manifest.txt`（89 个构建输入）

## 需求与授权

> 全部按你推荐的来，但是要保证原有功能全部都在，也就是你的改动只能让功能只多不少

即：全局换暖米色、训练页大计时器、历史页周条（三项推荐全部采纳），且**不允许任何功能回退**。

## 设计依据

- 前端设计方法：[anthropics/skills · frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md)（先 token 与结构、反默认自检、一次只花一个大胆的地方）。
- 参考氛围：FocusPomo（我的番茄）商店截图，存于 `.cache/ui-review/history-training-redesign-20261101/reference/`。只借暖米底 + 白卡 + 番茄橙 + 大圆角 + 大数字，不复制其素材、角色或布局。
- 方案：`docs/history-training-visual-plan.md`；合成原型 `.cache/ui-review/history-training-redesign-20261101/prototype.html`。

## 改动

### 1. 全局配色（变量名不变，只换值）

| 令牌 | 浅色 | 深色 |
| --- | --- | --- |
| surface-0 / 1 / 2 / 3 | `#f6efe6` / `#fff` / `#efe4d6` / `#e1d2be` | `#191411` / `#241d18` / `#2e251e` / `#3b2f26` |
| primary / secondary / muted | `#3e362c` / `#6b5d4e` / `#7a6a5c` | `#f7efe5` / `#bcab99` / `#9c8a76` |
| accent / accent-light | `#ef7a34` / `#b0511a` | `#ff9250` / `#ffb183` |
| action / on-action | `#3a322a` / `#fbf6ef` | `#f2e7da` / `#191411` |
| strength / aerobic / rest | `#ef7a34` / `#7ea457` / `#9a8b7b` | `#ff9250` / `#9cc077` / `#a29280` |

同时更新：阴影改暖调、休息计时卡独立配色、`theme-color`（`#f6efe6` / `#191411`）、favicon、`.brand-mark` 改番茄橙、部位色板改暖色（图表仍可区分）。

主按钮改成暖墨色药丸、橙色只做高亮——这是参考对象的核心对比关系，也让「结束训练」这类主操作不再和强调色抢。

### 2. 历史页

- **新增本周七天条**：一–日七格，练过的当天填色、今天反白、未来半透明；数据来自已加载的 `sessions`，**休息日不算训练日**，翻筛选条件时周条不跟着变。
- 卡片改为中性白卡 + **左侧 4px 类型色条**（力量番茄橙 / 有氧橄榄绿 / 休息暖灰），不再整圈彩边。
- 卡片标题 17px/700、指标数字 17px/750；时间移到右侧弱化。
- 日期分组去掉小圆点和大写字母间距。

### 3. 训练页

- **大计时器**成为页面主视觉（`clamp(44px,13vw,58px)`），下面一行「已完成 x / y 组 · n / m 个动作」。
- **每动作一枚进度点**，全部完成时染色；容器的 `role="progressbar"` 保留原来的百分比语义（`aria-valuenow`）。
- 页头那枚小时间改为**仅在大计时器滚出视口后出现**（IntersectionObserver），避免同屏两个相同数字，同时滚到动作列表深处仍能看到时长。
- 动作卡改 22px 圆角、去掉描边只留阴影，序号变成 26px 色块（完成时填强调色）。

## 功能保持清单（逐项确认未删）

训练页：加组（虚线圆圈）、删组、组号切热身、重量/次数/RPE 滚轮与键盘、完成勾选、替换动作、移除动作、拖拽排序（含方向键）、休息倒计时（±30s/跳过/更多选项）、后台推送状态、训练备注、结束/放弃训练、空状态。

历史页：筛选（日期/类型/清除）、按日分组、左滑删除（账号走归档）、右滑再次训练、点击进详情、账号同步提示、补录入口、空状态与未登录状态。

其他页：首页、趋势（月历四态 + 六周柱图 + 体重）、模板、动作库、设置、云服务、教练面板均只换配色，结构未动。

## 验证

- `npm run build`、`npm run lint`：0 问题。
- `tests/contracts/check-*.mjs`：**16/16**。
- 上一批 36 项回归 `.cache/mobile-audit/verify.js`：**36/36**（确认框、动作库删除、体重删除、44px 触控、导航高亮、无原生 confirm 等）。
- 上一批 16 项回归 `.cache/mobile-audit/verify2.js`：**13/16**，3 项失败均为本批之前用户明确要求的删除：`保留「+ 加一组」`（第 23 批改符号）、`历史卡片显示部位药丸`×2（第 24 批删除标签）。
- 本批整站巡检 `.cache/ui-review/history-training-redesign-20261101/review.cjs`：主页/历史/趋势/模板/设置 × 深浅色 + 训练页深浅色 + 320px，全部无横向溢出、无未捕获异常；768px 单测无溢出。
- 对比度（WCAG）：正文与两档次要文字在新底色上均 ≥4.5:1（最低 muted on canvas 4.55、accent-light on canvas 4.56）；深色主题全部 ≥4.99。
- 隔离包检查 30 项通过；暂存 `sha256sum -c` 与镜像 ID 核对通过。
- 部署：`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`。
- 公网：`index-DQvLj9Nn.js` / `index-DeHWEF4_.css` 与本地构建 sha256 一致；`sw.js` 预缓存同一组；CSS 含 `#f6efe6` / `.workout-hero` / `.history-week` / `#ef7a34`；7 个路由与深链 200、`/actuator/health` 与 `/.env` 404；`theme-color` 为 `#f6efe6`；匿名浏览器 14/14。

## 已知限制

- 本周七天条只统计**已加载**的会话；历史分页没加载到的更早日期不会点亮（当周一般都在首页内，但理论上可能少算）。
- 历史分组标题仍用 `2026年11月1日` 的完整年份写法，未随视觉改版缩短。
- iOS 真机未验证：大计时器下的滚动手感、暖色在户外亮度下的可读性需要你实机看一眼。
- 旧的蓝色视觉文档（`docs/visual-refresh-plan.md` 等）未改，仍描述上一套配色，属于历史记录。

## 回滚

`/opt/workout/releases/training-v1-20261101-b931bf5c` 与镜像 `workout-web:training-v1-20261101-b931bf5c` 保留：`active-release` 指回该目录，再 `up -d --no-deps web`。
