# 第 21 批：手机端缺陷修复上线（仅 web）

- 发布版本：`training-v1-20261101-5784c2fb`
- 上一版本：`training-v1-20261031-b497f8e5`
- 站点：https://gtworkout.top
- 范围：**仅替换 web 容器**。server 容器 `0f980556…`、db 容器 `6793a828…` 的 ID 与镜像在发布前后完全一致，未重建、未迁移、未导入数据。
- 备份：`/opt/workout/backups/20261101T134936Z-2gXa0EIs`（`backup-server.sh` 输出 `Logical archive created and listed` 后才继续）

## 内容

按 [手机端缺陷审计](../verification/2026-11-01-mobile-usage-review.md) 的 22 项修复，详见 [修复验证](../verification/2026-11-01-mobile-fix-verification.md)。要点：

- 新增共享 `ConfirmDialog`，替换全部原生 `confirm`/`alert`：结束训练、移除/替换动作、模板删动作、删模板、批量改组数、体重删除、历史记录删除、历史编辑删除。
- 结束训练前先说明「已勾选 N 组 · 时长」，不足 1 分钟时按钮直接写「结束（不记录）」。
- 首页「新建模板」移到小节标题右侧，`/templates?new=1` 直达命名框。
- 动作库支持删除（服务端归档）、体重支持删除、模板支持工作组/次数/热身组。
- 进度文案区分「组」与「个动作」，模板相关文案统一「我的模板」，部位命名统一，底部导航不再错高亮。
- 页头返回键、主题切换放大到 44×44；补训练页空状态、未登录历史页与体重禁用说明；内部错误码翻成中文。

## 验证

本地：`npm run build`、`npm run lint` 0 问题、16 项契约脚本、36 项 Playwright 合成回归（本机 preview + 本地合成后端）。

包与暂存：隔离包检查 19/19 通过；上传后 `sha256sum -c` 全通过、镜像 ID 逐个核对、`STAGED_ONLY_NO_APPLICATION_OR_DATABASE_STARTED`。

部署：`docker compose up -d --no-deps --pull never --wait --wait-timeout 120 web` 只重建 web，`WEB_ONLY_UPGRADE_HEALTHY_SERVER_DB_UNCHANGED`。

公网：

| 检查 | 结果 |
| --- | --- |
| `/` `/history` `/stats` `/settings` `/templates` `/exercises` `/cloud` | 全部 200 HTML |
| `/session/<不存在>` | 200（SPA 深链） |
| `/api/status` | 200 |
| `/actuator/health` `/.env` `/assets/absent.js` | 全部 404 |
| HTML 引用资源 | `index-GXmBI8jc.js` / `index-_fbcTGx-.css` |
| 资源 sha256 与本地构建 | 完全一致 |
| `sw.js` 预缓存 | 同一组资源 |
| 匿名浏览器 14 项（标题、44×44、CTA 位置、弹层、文案、无原生弹窗、无异常） | 14/14 通过 |

## 回滚

上一版本目录 `/opt/workout/releases/training-v1-20261031-b497f8e5` 与镜像 `workout-web:training-v1-20261031-b497f8e5` 均保留：把 `active-release` 指回该目录，再执行一次 `up -d --no-deps web` 即可，同样不触碰 server/db。

## 已知限制

- 动作归档端点 `POST /exercises/{id}/archive` 只存在于生产 server 镜像中，**未进入 git 提交历史**（`HEAD` 的 `WorkoutController` 没有 archive 路由）。若日后从 HEAD 重建 server 镜像，历史删除与动作库删除会 404，需要先补提交。
- 未做 iOS 真机验收；深色主题、320px 窄屏、横屏未覆盖。
- 「取消/放弃训练」未实现（账号模式下会留下孤儿云端记录，需后端配合）；确认框已提供「继续训练」。
