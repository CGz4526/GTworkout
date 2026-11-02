# 2026-11-02 趋势默认与「我的」简化验证

## 版本

- 发布：`training-v1-20261102-375c7ada`
- 上一版：`training-v1-20261102-40eccd1d`
- Web only；server/db 未变。

## 构建与契约

```powershell
npm run build
npm run lint
# 18 个 check-*.mjs 全部通过
```

`check-training-frequency` 新增：
- `restDays` 只计入没有训练的显式休息日；
- 休息日不增加 `total`/`average` 的训练天数口径。

## 趋势实测

隔离合成账号（10/21 休息、10/22 力量+有氧、10/23 有氧）：

- 默认范围 active `3月`；
- `.trend-calendar.open === true`；
- `.trend-more.open === true`；
- 图例：`休息 / 仅有氧 / 仅力训 / 力训 + 有氧`；
- 每周明细：10/19 周 `力量1 / 有氧2 / 休息1 / 训练2`；
- 柱状图堆叠顺序休息→有氧→力量→both，颜色 token 由 `#eadcf4` → `#cda6ee` → `#d76ac9` → `#7a1f72`；
- 390/320 无横向溢出。

截图：
- `.cache/ui-review/a-cockpit-20261102/trend-settings/01-trends-default-390-dark.png`
- `03-trends-frequency-390-dark.png`
- `04-settings-simplified-390-dark.png`
- `06-settings-simplified-320-dark.png`

## 我的实测

- `.settings-export` 存在，`.settings-import-toggle` 存在；
- `.settings-cloud`、`.settings-legacy` 不存在；
- `.thumb-dock` 数量 0（移除底部重复导出）；
- 文案含“账号数据会在有网时自动上传到服务器；不需要手动云备份。”；
- 390/320 无横向溢出。

## 线上验证

- active-release `/opt/workout/releases/training-v1-20261102-375c7ada`
- JS `index-CNo4556m.js` SHA-256 `2e6cfb79a8e01b908153d2d09cbbeeb2c5857fce47ccf8c0a297eacc471255a3`
- CSS `index-BaXbWIXX.css` SHA-256 `ba2966a335ba0f8270228024a10641bef27339af9cff545131a8b74286e56e7f`
- 与本地 dist 一致；`/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、JS/CSS 均 200；sw 含新 JS。
- 备份 `/opt/workout/backups/20261102T031107Z-fwBmLDao`；server/db 容器 ID/镜像未变。

## 已知边界

- 我的页不再有云备份/教练入口；`/cloud` 路由仍存在，需直接访问，若需要入口另确认。
- 账号“有网自动上传”沿用既有后台同步；本次未增加手动上传/云备份按钮。
- 柱状图新增休息段是展示变化；训练天数/周均口径未变。
- iOS/PWA 安装态、软键盘/安全区未测；未执行 schema 迁移、server/db 重建、文件删除或 Git commit/push。
