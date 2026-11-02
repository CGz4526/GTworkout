# 第 22 批：训练页重做与历史部位标识上线（仅 web）

- 发布版本：`training-v1-20261101-0b3e7618`
- 上一版本：`training-v1-20261101-5784c2fb`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server `0f980556…`、db `6793a828…` 的容器 ID 与镜像在发布前后完全一致。
- 备份：`/opt/workout/backups/20261101T141057Z-LDJhCTC2`（`backup-server.sh` 输出成功标记后才继续）

## 内容

详见[本批验证](../verification/2026-11-01-workout-page-and-history.md)：

1. 训练页支持拖拽调整动作顺序（Pointer Events + 中心点判定槽位，方向键兜底）。
2. 训练页精简：删掉「移除最后一组」「动作选项」折叠、「记录中/待添加组」、热身提示；替换/移除改为卡片右上角图标；「+ 添加一组」改为一行文字按钮。
3. 历史卡片左上角改为实心部位药丸（图标 + 部位名，超过两个显示 +N）。
4. 补完审计遗留项：模板名不再同屏重复、组号与删组加宽到 40×44、结束弹层增加「放弃本次训练」；并修掉「已放弃的训练仍可从旧链接进入编辑」。

## 验证

本地：`build` / `lint` 0 问题、16 项契约、36 项旧回归、16 项新回归、320px 与 390px 无横向溢出。

包与暂存：隔离包检查 19/19；上传后 `sha256sum -c` 全通过、镜像 ID 逐个核对、`STAGED_ONLY_NO_APPLICATION_OR_DATABASE_STARTED`。

部署：`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`，只重建 web。

公网：

| 检查 | 结果 |
| --- | --- |
| `/` `/history` `/stats` `/settings` `/templates` `/exercises` `/cloud` | 全部 200 HTML |
| `/session/<不存在>` | 200（SPA 深链） |
| `/api/status` | 200 |
| `/actuator/health` `/.env` `/assets/absent.js` | 全部 404 |
| HTML 引用资源 | `index-BWYgxYbZ.js` / `index-Ci-xmST2.css` |
| 资源 sha256 与本地构建 | 完全一致 |
| `sw.js` 预缓存 | 同一组资源 |
| 部署 CSS 含 `.history-part-badge` | 是（证明新样式确实上线） |
| 匿名浏览器 14 项 | 14/14 通过 |

## 回滚

`/opt/workout/releases/training-v1-20261101-5784c2fb` 与镜像 `workout-web:training-v1-20261101-5784c2fb` 均保留：把 `active-release` 指回该目录，再执行一次 `up -d --no-deps web`。

## 已知限制

- 拖拽在 iOS Safari 真机上的手感未验证（`setPointerCapture` 行为需实机确认）。
- 力量卡片不再显示「力量」二字，改由部位药丸 + 边框颜色表达。
- 动作归档端点仍未进入 git 提交历史（生产 server 镜像里有，从 HEAD 重建会丢失）。
