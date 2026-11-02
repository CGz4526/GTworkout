# 2026-11-02 训练日历有氧标记热修验证

## 版本

- 热修：`training-v1-20261102-d2933702`
- 上一版：`training-v1-20261102-211f0df8`
- 范围：Web only；server/db 未动。

## 代码验证

```powershell
npm run build
npm run lint
# 18 个 check-*.mjs 全部通过
node tests/contracts/check-calendar-days.mjs
node tests/contracts/check-training-frequency.mjs
```

- Calendar：`sessionMarkerKind` 5 个新增断言通过（显式 AEROBIC 且 aerobic=false、显式 STRENGTH 且 aerobic=true、REST、legacy aerobic、legacy 空休息）。
- Training frequency：显式类型 + 旧标志混合同日测试通过；Asia/Shanghai、America/New_York 均通过。
- 日历日期键改用本地日期键；月历/主图/历史使用同一本地日期语义。

## 浏览器实测

隔离 Testcontainers 合成数据：

- 10/22：力量 + 有氧；
- 10/23：有氧；
- 10/21：休息；
- 10/22/23 有体重。

在 `/stats` 打开“训练日历 · 四态”，切到 2026年10月：

- 10/22：`calendar-cell calendar-mixed`，`aria-label="2026年10月22日 力量和有氧"`，`calendar-mixed-mark`。
- 10/23：`calendar-cell calendar-aerobic`，`aria-label="2026年10月23日 有氧训练"`，`calendar-aerobic-mark`。
- 390/320 无横向溢出；深/浅截图已留存。
- 截图：
  - `.cache/ui-review/a-cockpit-20261102/calendar-fix/04-calendar-aerobic-390-dark.png`
  - `05-calendar-aerobic-390-light.png`
  - `06-calendar-aerobic-320-dark.png`

## 线上验证

- active-release：`/opt/workout/releases/training-v1-20261102-d2933702`
- 线上 JS：`index-Aru5oFfv.js` SHA-256 `24a9ce0d4d00a13f27e7101dda50a0f846c7e2103b060df8e171dd168f73dbc8`，与本地 dist 一致。
- CSS：`index-C3iM5J6o.css` SHA-256 `39afb182...01212`，未变。
- `/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、JS/CSS 全部 200；sw 含新 JS。
- web healthy；server/db 容器 ID/镜像未变。
- 备份：`/opt/workout/backups/20261102T025148Z-Rsp1pepk`。
- 发布记录：`.cache/server-release/training-v1-20261102-d2933702/approved-web-update.log`、`post-deploy-server.log`、`release-verify.json`。

## 已知边界

- 若某条极旧记录既没有 `trainingType`，也没有 `aerobic`（且没有可用于判断的距离），仍无法可靠推断为有氧；本次没有凭空猜测。
- 未在用户真实账号上读取或修改数据；线上验证以资产/容器/路由和隔离合成日历为准。
- iOS/PWA 安装态未实测；需要关闭重开或等 SW 更新。
- 未执行 schema 迁移、server/db 重建或文件清理。
