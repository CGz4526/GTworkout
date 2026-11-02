# 给后续 agent 的上线速查

适用：gtworkout.top（120.48.174.63）的**纯前端更新**。后端/数据库改动不能套用此流程。此文档不授权发布；先读AGENTS.md并取得本次生产发布批准。保留用户未提交修改，不自动Git提交/push，不清理版本、卷或备份。

## 为什么需要PowerShell 7

infra发布脚本有`#requires -Version 7.4`，还使用现代.NET的`Path.GetRelativePath`；Windows PowerShell 5.1不满足运行条件。**先找现有运行时，不要默认下载安装。** 已核实本机Codex自带可用版本位于下方备用路径；路径可能随客户端更新变化。

```powershell
Set-Location D:\CCDevelop\workout-master
$workoutPwsh = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
if (-not $workoutPwsh) {
  $workoutPwsh = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe'
}
if (-not (Test-Path -LiteralPath $workoutPwsh)) { throw '未找到pwsh；请先检查Codex运行时。安装新全局依赖须单独批准。' }
& $workoutPwsh -NoProfile -Command 'if ($PSVersionTable.PSVersion -lt [version]"7.4") { throw "Requires PowerShell 7.4+" }; $PSVersionTable.PSVersion.ToString()'
if ($LASTEXITCODE -ne 0) { throw 'PowerShell版本不符合要求' }
```

不要把Windows PowerShell的执行策略改成Unrestricted，也不要为此修改PATH或在服务器安装PowerShell。Ubuntu服务器运行Bash与Docker；pwsh仅用于本机打包/传输脚本。

## 本机验证与准备

1. 检查用户本批改动与已部署版本，运行`npm.cmd run build`、`npm.cmd run lint`及受影响契约；布局需隔离页面实际查看。
2. 检查`.cache/server-release/current.json`与其payload/release.json、`.cache/remote-access/current.json`是否存在。前者可能只是最近**打包**版本，并不等于已上线；通过SSH读取`/opt/workout/config/active-release`确认线上基线。缓存缺失时停止补齐上下文，不猜密码/主机指纹或直接空库初始化。
3. 生成新唯一版本ID，不覆盖旧目录。逐步检查退出码，失败立即停止。

```powershell
$releaseId = 'training-v1-{0}-{1}' -f (Get-Date -Format yyyyMMdd),([guid]::NewGuid().ToString('N').Substring(0,8))
& $workoutPwsh -NoProfile -File infra/prepare-web-revision.ps1 -ReleaseId $releaseId
if ($LASTEXITCODE -ne 0) { throw '打包失败，停止发布' }
& $workoutPwsh -NoProfile -File infra/check-server-package.ps1
if ($LASTEXITCODE -ne 0) { throw '隔离检查失败，停止发布' }
& $workoutPwsh -NoProfile -File infra/stage-server-release.ps1 -AllowExistingProduction
if ($LASTEXITCODE -ne 0) { throw '暂存失败，停止发布' }
```

逐步检查退出码。prepare仅构建Web并沿用基线server/db镜像；check使用自身隔离容器；stage核对归档/镜像摘要后暂存，不启动应用。不要把stage输出当已上线。

## 批准后仅更新Web

使用remote-access元信息里的专用keyPath/knownHostsPath做SSH，必须`BatchMode=yes`、`IdentitiesOnly=yes`、`StrictHostKeyChecking=yes`；禁止读取/复制私钥内容或跳过指纹校验。用户核验ED25519指纹：`SHA256:fXxHq3aNHqNIxgU2tJin9cLWZw3s82amCd4eSxacYVw`。

在服务器Bash中顺序执行（新旧版本路径先核对，不直接复制带占位符的命令）：

1. 确认active-release等于本批预期旧版本；记录server/db容器完整ID；进入`/opt/workout/releases/<本次新版本>`，运行`sha256sum -c SHA256SUMS`。
2. `bash ./backup-server.sh`成功后继续，记录备份目录；保留旧镜像，不做清理。
3. `. ./release-images.sh`；设置进程变量：域名gtworkout.top、TLS目录/opt/workout/tls、绑定0.0.0.0、端口80/443、训练写开启、注册关闭。数据库密码仅服务器从`/opt/workout/config/database-password`读入进程内（文件需0600）；不写.env、不echo、不开启set -x、不输出Compose展开配置或docker inspect完整Env。
4. `bash ./reload-server-tls.sh --check-only`，再运行Compose的`config --quiet`检查。
5. 仅执行以下Web更新：

```bash
docker compose --env-file /dev/null -p workout-prod -f compose.server.yaml up -d --no-deps --pull never --wait --wait-timeout 120 web
```

6. Web健康且server/db容器ID与更新前完全相同，才将active-release写为新目录；失败不写成功标记，保留日志并处理。

可参考本机忽略目录中**上一已部署批次**的`approved-web-update.sh`，审阅后复制为新批次并修改target/预期旧版本。该文件是历史执行证据，不是永久通用入口。**纯前端不要运行upgrade-server.sh或对整个Compose执行up，它们可能涉及server/db。**

## 发布后验收与记录

公网首页/历史/趋势/设置/详情深链返回正常；HTML引用的新JS/CSS与本批构建一致，SW预缓存包含新JS。核验Web健康、server/db未重建、active-release正确。不用真实训练做新增/删除测试，不为验收调用模型。手机关闭重开等待PWA更新，不建议清除网站数据。

docs/delivery/增加本批说明并更新docs/progress.md；脱敏证据放.cache/server-release/<唯一版本>/，记录实际验证、备份、失败和限制。备份创建不等于已完成恢复或异地灾备。
