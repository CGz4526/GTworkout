# 2026-11-22-04 软件版本号标识上线

## 变更

- “我的”页面底部新增软件版本号。
- 本地开发显示“开发版”；正式 Web 发布由构建脚本自动注入本次 release ID，不读取固定的 `package.json` 版本。
- `prepare-web-revision.ps1` 与完整发布脚本均通过 Docker build arg 注入版本，后续每次生成新发布包都会自动更新版本号。

## 验证与发布

- `npm run build`、`npm run lint`、`git diff --check` 通过。
- 隔离发布包检查 30 项通过。
- 仅更新 Web 至 `training-v1-20261122-4b056788`；发布前逻辑备份为 `/opt/workout/backups/20261122T011954Z-zrkpTKlg`。
- 线上 `settings` 返回 200，线上 JS 已包含 `training-v1-20261122-4b056788`；Web healthy，server/db 容器 ID 与镜像未改变。

## 使用方式

打开手机 App 的“我的”页面，在底部查看“版本 `training-v1-20261122-4b056788`”。以后更新成功后，重新打开或刷新页面，版本号应随线上 release ID 变化。
