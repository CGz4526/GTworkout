# 第 23 批：训练页动作板块重做（仅 web）

- 发布版本：`training-v1-20261101-492ef281`
- 上一版本：`training-v1-20261101-0b3e7618`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server `0f980556…`（`workout-server:training-v1-20261031-0b6f7e29`）与 db `6793a828…`（`workout-postgres:training-v1-20261030-b74c9f21`）的容器 ID 与镜像在发布前后完全一致，仍为 V8。
- 备份：`/opt/workout/backups/20261101T143247Z-NALQUw0P`（`backup-server.sh` 输出成功标记后才继续）
- 源码快照：89 个构建输入的 SHA-256 清单，`.cache/ui-review/workout-card-20261101/source-manifest.txt`；打包前后各校验一次，`SOURCE UNCHANGED`。

## 需求

> 优化一下训练时，每个动作板块的前端显示，现在太丑了。
> 添加一组的文字能不能改成简单一个符号？用文字并占一行太冗余了

## 改动

### 1. 组表格去掉「输入框感」

原来每行是「三个浅蓝填充方块 + 一个 44px 灰圆 + 一个 ×」，六列全是框，视觉上像张表单而不是训练记录。现在：

| 元素 | 之前 | 现在 |
| --- | --- | --- |
| 组号 | 透明按钮里的纯数字 | 30px 圆点；热身＝琥珀色，已完成＝浅蓝描边 |
| 重量 / 次数 / RPE | 带边框和填充的方块 | 无边框纯数字，`tabular-nums`；空值是一枚淡色 `—` |
| 完成勾选 | 44px 灰底大圆 | 26px 圆点（触控区仍 44px），完成时实心蓝底 + 白色对勾 |
| 删除 | 18px 的 `×` 文本 | 16px 图标，默认淡灰，按下才变红 |
| 行底色 | Tailwind 半透明类叠加 | `.set-row.is-done` / `.is-warmup`，整行轻染色 |

### 2.「加一组」改成符号

删掉占满一行的「+ 加一组」文字按钮，改成落在**组号列下一位**的 26px 虚线圆点「＋」（触控区 44px，`aria-label="给<动作名>添加一组"`）。点一下仍然走原来的 `addSet`，继承上一组重量/次数、新组未完成等规则全部不变。

### 3. 列宽与共享控件

- 新增 `.set-grid`，把六列宽度集中到一处；表头、数据行、加组按钮共用，杜绝以前「表头用 auto、数据行用 44px 导致 RPE 列整体右移 36px」的错位。实测六列中心偏差 0px。
- `src/components/CheckButton.tsx` 改为 `check-button` + 内层圆点结构（该组件此前只在训练页使用，没有其他调用点）。

## 验证

本地（同一份源码快照）：

- `npm run build`、`npm run lint`：0 问题。
- `tests/contracts/check-*.mjs`：**16/16** 通过。
- 上一批回归 `.cache/mobile-audit/verify.js`：**36/36** 通过。
- 上一批回归 `.cache/mobile-audit/verify2.js`：**15/16**，唯一失败项是「保留『+ 加一组』」——本批正是要删掉这行文字，属于预期变更。
- 本批隔离检查 `.cache/ui-review/workout-card-20261101/check.cjs`：**20/20**，覆盖刷新后重新进入、列中心对齐、每行 ≥44px、数字格无边框/填充、组号圆形、勾选与加组的触控/视觉尺寸、点符号加组、拖拽改序、组号切换热身、320/390 无横向溢出。

包与暂存：`check-server-package.ps1` **30 项通过**；上传后 `sha256sum -c` 全通过、三个镜像 ID 逐个核对、`STAGED_ONLY_NO_APPLICATION_OR_DATABASE_STARTED`。

部署：`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`，只重建 web。

公网：

| 检查 | 结果 |
| --- | --- |
| `/` `/history` `/stats` `/settings` `/templates` `/exercises` `/cloud` | 全部 200 HTML |
| `/session/<不存在>` | 200（SPA 深链） |
| `/api/status` | 200，`trainingWrites:true`、`assistant:false` |
| `/actuator/health` `/.env` `/assets/absent.js` | 全部 404 |
| HTML 引用资源 | `index-DROfxyvV.js` / `index-DHfoRANU.css` |
| 资源 sha256 与本地构建 | 完全一致 |
| `sw.js` 预缓存 | 同一组资源 |
| 部署 CSS 含 `.set-grid` `.set-add` `.check-button` `.set-value` | 是（新样式确实上线） |
| `manifest.webmanifest` | 200 |
| 匿名浏览器 14 项 | 14/14 通过 |
| 数据库计数（发布后） | 134 训练 / 560 动作记录 / 1802 组 / 41 资源，schema V8 |

## 附：进入本批时工作区的状态

开始改动前，`src/pages/ActiveWorkout.tsx` 与 `src/index.css` 已在 22:14 被改过（`git` 里仍全是未提交状态）：CSS 已写好 `.set-value` / `.set-row` / `.set-add` 与圆点规则，但 JSX 没接上，`Plus`、`X` 两个图标 import 变成未使用，`tsc` 直接报 TS6133 **编译不过**。本批按同一设计方向把 JSX 接完整（未使用 import 重新变成实际图标），**没有回退**这两处已有改动，也没有触碰其他未提交文件。

## 回滚

`/opt/workout/releases/training-v1-20261101-0b3e7618` 与镜像 `workout-web:training-v1-20261101-0b3e7618` 均保留（服务器现有 32 个 web 镜像未清理）：把 `active-release` 指回该目录，再执行一次 `up -d --no-deps web`。

## 已知限制

- iPhone 真机手感未验证：圆点的实际点按命中率、虚线圆点的可发现性需要你实机看一眼。
- 历史编辑页（`SessionDetail`、`AccountSessionDetail`）仍沿用 `.set-type-flag` 的纯数字样式，没有同步改成圆点——本批只改训练页，避免动到你没要求的页面。
- 训练总结页（`showSummary`）仍是原来的 `summary-set-row` 表格，未跟随重做。
- 加组圆点没有文字，只能靠虚线圆点的形状表达「添加」；如果实机上觉得不够明显，下一批可以换成实心「＋」或加一圈浅色底。
