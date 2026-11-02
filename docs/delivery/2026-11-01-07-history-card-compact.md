# 第 26 批：历史卡片压紧（部位 + 时长 + 起止时间）（仅 web）

- 发布版本：`training-v1-20261101-3321f4f0`
- 上一版本：`training-v1-20261101-8f1a7343`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server `0f980556…`、db `6793a828…` 容器 ID 与镜像发布前后完全一致，schema 仍 V8。
- 备份：`/opt/workout/backups/20261101T150709Z-BwyA765x`
- 源码快照：`.cache/ui-review/history-compact-20261101/source-manifest.txt`（89 个构建输入）

## 需求

> 历史记录里面，每个训练的框都紧凑一些，现在太空了，可以把训练容量、动作和组数都删掉不显示，保留最重要的训练部位和时长，顺便把时间改成是几点到几点。

## 改动

卡片从「三行 + 指标行」压成两行，高度 110px → **65px**：

```
┃ 推拉日                     1时8分20秒 ›
┃ 胸部 · 背部              22:03–23:12
```

- **删掉**：训练容量（kg·次）、动作数、有效组数；顶部那行单独的「22:40」也一并替换。
- **保留**：训练部位（多部位用 `·` 连接，超过两个显示 `+N`；取不到时显示「力量」）、训练时长。
- **时间改区间**：`起–止`，取 `startTime`（旧记录退回 `date`）+ `duration` 计算，格式 `HH:mm–HH:mm`。
- 有氧卡：部位位显示「有氧 · 4.8 km」（距离不在用户要求删除的三项里，保留）。
- 休息卡：只有一行「休息日 … 全天」。
- 卡片圆角 18→16px、内边距与色条同步收窄。

部位推导沿用第 24 批删除前的那套逻辑（按动作 id 查库 → 名称/部分匹配 → 多关节关键词补充），已从 `.cache/ui-review/history-badge-20261101/removed-body-part-helper.md` 取回并适配到 `workspace.exercises`。

## 功能保持

左滑删除、右滑再次训练、点击进详情、筛选、按日分组、体重/照片/饮食页脚（有数据时才显示）、账号同步提示全部不变；容量/动作数/组数在详情页仍完整可见，只是列表不显示。

## 验证

- `npm run build`、`npm run lint`：0 问题。
- `tests/contracts/check-*.mjs`：**16/16**。
- 上一批 36 项回归（`.cache/mobile-audit/verify.js`）：**36/36**。
- 上一批 16 项（`verify2.js`）：**13/16**，3 项失败仍是第 23/24 批用户明确删除的内容。
- 本批卡片断言 `.cache/ui-review/history-training-redesign-20261101/check-card.cjs`：**7/7**——无容量/动作/组数文案、保留时长、保留部位、时间形如 `19:40–20:48`、卡片高度 65px（≤90）。
- 整站巡检（390 深浅 + 320 + 768）：无横向溢出、无未捕获异常。
- 隔离包检查 30 项通过；`sha256sum -c` 与镜像 ID 核对通过；`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`。
- 公网：`index-VhoNQNyV.js` / `index-CavQA6aE.css` 与本地构建 sha256 一致；`sw.js` 预缓存同一组；CSS 含 `.history-card-name` / `.history-card-range`、**不再含** `.history-card-metrics`；路由与深链 200、`/actuator/health` 404。

## 已知限制

- 部位靠动作名与动作库反推；跨账号导入但没有匹配动作库的历史，可能只显示「力量」。
- 时长仍是「1时8分20秒」，秒数在列表里略长；如需要可改成「1 小时 8 分」或只到分钟。
- 部位推导有多个动作时为去重后的集合顺序，未做重要性排序。

## 回滚

`/opt/workout/releases/training-v1-20261101-8f1a7343` 与镜像 `workout-web:training-v1-20261101-8f1a7343` 保留：`active-release` 指回该目录，再 `up -d --no-deps web`。
