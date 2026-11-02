# 2026-11-02 趋势默认/四态柱状图与「我的」简化

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-375c7ada`（上一版 `training-v1-20261102-40eccd1d`）
- 触发：用户要求趋势默认打开三个月、训练日历默认展开、更多分析默认展开；柱状图按休息→有氧→力训→both 由浅到深；我的页去掉冗余数据板块，只保留导出/导入，账号有网自动上传。

## 趋势

- 默认范围 `3月`（当前月 + 前两月）。
- “训练日历 · 四态”默认 `open`。
- “更多分析”默认 `open`。
- 六周频率柱状图新增“休息”堆叠段，堆叠顺序：休息 → 仅有氧 → 仅力训 → 力训+有氧。
- 四个颜色按浅到深：
  - 休息 `#eadcf4`
  - 仅有氧 `#cda6ee`
  - 仅力训 `#d76ac9`
  - 力训+有氧 `#7a1f72`
- 图例同步为“休息 / 仅有氧 / 仅力训 / 力训 + 有氧”；每周明细增加休息列。
- `trainingFrequency` 增加 `restDays`：只计没有训练的显式休息日；训练天数/周均口径不变。

## 我的

- 删除数据区的：
  - “云备份与教练”入口
  - “此设备旧数据”折叠与旧设备导出
  - “本机与账号分离”说明
  - 底部固定“导出训练数据”dock（避免与数据卡重复）
- 只保留：
  - **导出数据**（账号数据 JSON）
  - **导入数据**（原有云备份导入流程，标题改为导入数据）
  - 说明“账号数据会在有网时自动上传到服务器；不需要手动云备份。”
- 账号卡、模板/动作库入口、后台提醒、备案号保留；云/教练路由仍存在但“我的”不再提供入口（按本次要求收敛）。

## 验证

- `npm run build`、`npm run lint` 通过；18 个契约全部通过。
- 新增 `restDays` 频率测试（休息日不与训练日重复计数）。
- 隔离合成账号：
  - 趋势默认 active `3月`，`.trend-calendar`/`.trend-more` 均为 open；
  - 图例顺序为 休息 / 仅有氧 / 仅力训 / 力训+有氧；
  - 每周明细显示 10/19 周 `力训1 / 有氧2 / 休息1 / 训练2`；
  - 我的页存在导出、导入，不存在云备份/旧数据板块和底部 dock；
  - 390/320 无横向溢出。
- 截图：`.cache/ui-review/a-cockpit-20261102/trend-settings/01-trends-default-390-dark.png`、`03-trends-frequency-390-dark.png`、`04-settings-simplified-390-dark.png`、`06-settings-simplified-320-dark.png`。

## 发布

> 中间版本 `40eccd1d` 曾短暂上线，随后用 `375c7ada` 统一“力训”文案；当前 active 为 `375c7ada`。

- 线上 JS `index-CNo4556m.js` SHA-256 `2e6cfb79...1255a3`；CSS `index-BaXbWIXX.css` SHA-256 `ba2966a3...6e56e7f`；与本地 dist 一致。
- 备份：`/opt/workout/backups/20261102T031107Z-fwBmLDao`。
- server/db 容器与镜像未变；web healthy；`/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、静态资源均 200。

## 未做

- 未执行 schema 迁移、server/db 重建、数据删除、Git commit/push。
- “我的”不再提供云备份/教练入口；如需恢复入口需另行确认。
- 账号自动上传依赖现有后台同步，不新增手动上传按钮。

## 回滚

- 旧 release `40eccd1d` 与镜像保留；只切换 web，不动 server/db。
