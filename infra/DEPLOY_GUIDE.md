# GTworkout 生产部署与双机发布指南

> 适用于本机与第二台电脑上的开发者或 AI Agent。本文件**不含任何私钥、密码或 Token**，可安全保存在仓库中。

## 1. 当前线上架构（2026-12-20 起）

- **GitHub 仓库**：`https://github.com/CGz4526/GTworkout.git`（主分支 `main`）
- **线上域名**：`https://gtworkout.top`
- **服务器**：`root@120.48.174.63`（Ubuntu，2 vCPU / 3.3 GiB RAM / 79 GB 磁盘）
- **入口反代**：**宿主机 `nginx`（`systemd: nginx`）**占用 `0.0.0.0:80` 与 `0.0.0.0:443`，同时托管两个独立项目：
  - `gtworkout.top` / `www.gtworkout.top` → `https://127.0.0.1:8443`（健身 App，Docker Compose 项目 `workout-prod`）
  - `money.gtworkout.top` → `http://127.0.0.1:3001`（独立记账项目「随手记」，`suishouji.service`）
- **健身容器端口**（由 [infra/start-server.sh](./start-server.sh) 默认绑定）：
  - `workout-prod-web-1`：`127.0.0.1:8088->80`、`127.0.0.1:8443->443`
  - `workout-prod-server-1`：仅内部 `8080`
  - `workout-prod-db-1`：仅内部 `5432`（持久化命名卷，严禁删除）
- **HTTPS 续期**：`/etc/letsencrypt/renewal/gtworkout.top.conf` 使用 `authenticator = webroot`（`/var/www/html`）；`deploy` 钩子调用 `/opt/workout/renew-server-tls.sh deploy`（无停机热重载容器 Nginx 与宿主机 Nginx）。
- **服务器关键目录**：
  - 发布版本目录：`/opt/workout/releases/<releaseId>`
  - 当前激活记录：`/opt/workout/config/active-release`
  - 自动数据库备份：`/opt/workout/backups/`
  - 生产配置与密钥（仅服务器 `root` 可读，禁止拷出）：`/opt/workout/config/`、`/opt/workout/tls/`

## 2. 强制红线

1. **禁止传 `--publish`**：宿主机 Nginx 已占用 `80/443`，给 `start-server.sh` 或 `upgrade-server.sh` 传 `--publish` 会导致端口冲突。
2. **禁止动共驻项目**：不要修改、重启或删除 `/etc/nginx/sites-enabled/money.gtworkout.top` 与 `suishouji.service`。
3. **禁止 `git add -A`**：用 `git add <具体文件路径>`，避免误提交 `.cache/`、`.claude/settings.local.json` 等本地敏感文件。
4. **禁止破坏数据卷**：严禁执行 `docker volume rm`、`docker compose down -v`。
5. **禁止把密钥入库或回显**：SSH 私钥、数据库密码、VAPID 密钥永远不进 Git 或聊天日志。
6. **禁止恢复 `pre`/`post` 停容器续期钩子**。

## 3. 版本号规范

- 局部修复 / 小优化 / UI 或文案微调：`v4.2.x`（patch）
- 大模块新增或重构：`v4.3`（minor）
- 重大架构 / 代际升级：`v5.0`（major）

每次正式上线均须：打 Git tag → `git push origin main` → `git push origin <tag>` → 使用对应 `APP_VERSION` 构建镜像。

## 4. 两台电脑各自独立 SSH 密钥配置（推荐做法）

不要在两台电脑之间复制同一把私钥；**每台电脑使用独立 ED25519 密钥**，后续任一台电脑更换或遗失时，只需从服务器删除那一行公钥即可，不影响另一台。

### 当前已授权密钥（仅指纹与注释，无私钥内容）
- 第 1 台电脑：`workout-baidu-deploy-20261017`（`SHA256:F5g3rZEPQf0aJqmn8NOBJkgueYpiwYX6kJ3ag8Q86uc`，本机默认路径 `~/.ssh/workout_baidu_20261017_e62dae42`）

### 为第 2 台电脑接入发布权限
**步骤 1（在第 2 台电脑 PowerShell 执行）**：生成专属密钥
```powershell
ssh-keygen -t ed25519 -C "gtworkout-deploy-pc2" -f "$HOME\.ssh\gtworkout_deploy"
Get-Content "$HOME\.ssh\gtworkout_deploy.pub"
```
记下输出的那一行 `ssh-ed25519 AAAA... gtworkout-deploy-pc2`（这是**公钥**，可安全传递）。

**步骤 2（在已接入的第 1 台电脑或云厂商控制台执行）**：将公钥追加到服务器（注意：只追加，不要覆盖原有行）
```powershell
$pub = "ssh-ed25519 AAAA... gtworkout-deploy-pc2"  # 替换为第 2 台电脑的 .pub 整行内容
$key = "$HOME\.ssh\workout_baidu_20261017_e62dae42"
$cmd = "mkdir -p /root/.ssh && chmod 700 /root/.ssh && printf '%s\n' '$pub' >> /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && ssh-keygen -lf /root/.ssh/authorized_keys"
ssh -i $key root@120.48.174.63 $cmd
```

**步骤 3（在第 2 台电脑验证）**：
```powershell
ssh -i "$HOME\.ssh\gtworkout_deploy" root@120.48.174.63 "cat /opt/workout/config/active-release"
```
能看到 `/opt/workout/releases/training-v1-...` 即接入成功。

**（可选）在第 2 台电脑安装环境**：
- Git、Node.js 24、Docker Desktop（仅前端改动不需要本地 Java；若改了后端 `server/`，可在容器构建阶段自动编译并跑单测）。
- 克隆仓库：`git clone https://github.com/CGz4526/GTworkout.git`

**（如需）撤销某台电脑的发布权限**：
```bash
# 查看所有已授权公钥及注释
ssh-keygen -lf /root/.ssh/authorized_keys
# 删除包含对应注释的那一行（示例：gtworkout-deploy-pc2），先备份再删
cp /root/.ssh/authorized_keys /root/.ssh/authorized_keys.bak
grep -v 'gtworkout-deploy-pc2' /root/.ssh/authorized_keys.bak > /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
```

## 5. 一键发布脚本（两台电脑通用）

仓库已提供 [infra/deploy-release.ps1](./deploy-release.ps1)，自动完成：
1. 检查仓库与 `upgrade-server.sh`（确认不含 `--publish`）
2. 若本机尚无 `.cache/server-release/current.json`（如第 2 台电脑首次发布），自动从服务器当前激活发布目录拉取不含凭据的基线脚本
3. 构建 Docker 镜像（默认仅前端 `workout-web`；加 `-WithServer` 同时构建 `workout-server` 并跑全部后端单测）
4. 生成 `images.tar.gz`、`release-images.sh`、`release.json`、`SHA256SUMS` 并打包
5. `scp` 上传 → `sha256sum -c` → `docker load` → `bash ./upgrade-server.sh --database-approved`（升级前后各自动备份一次 DB）
6. 验收 `https://gtworkout.top/`、`https://gtworkout.top/api/v1/auth/csrf` 与 `https://money.gtworkout.top/` 均返回 `200`

### 使用示例
```powershell
# 1. 先跑代码检查与测试，并提交推送 GitHub + 打 tag
npm run lint
npm run build
npm run test:contracts
npm run test:training-sync
git add <具体改动文件>
git commit -m "fix(v4.2.10): 说明改动"
git tag -f v4.2.10
git push origin main
git push origin v4.2.10 --force

# 2. 仅前端发布（最常用）
powershell -ExecutionPolicy Bypass -File .\infra\deploy-release.ps1 -Version v4.2.10

# 3. 前后端一起发布（改了 server/ 时使用）
powershell -ExecutionPolicy Bypass -File .\infra\deploy-release.ps1 -Version v4.2.10 -WithServer

# 4. 指定非默认 SSH 私钥
powershell -ExecutionPolicy Bypass -File .\infra\deploy-release.ps1 -Version v4.2.10 -KeyPath "$HOME\.ssh\gtworkout_deploy"

# 5. 仅打包验证不上传服务器
powershell -ExecutionPolicy Bypass -File .\infra\deploy-release.ps1 -Version v4.2.10 -DryRun
```

> 提示：若在无持久后台 Docker Desktop 的 Windows 会话中运行，请先启动 Docker Desktop，或确保脚本内 `docker info` 返回正常版本号。

## 6. 回滚方法

服务器 `/opt/workout/releases/` 保留了历史发布包，`/opt/workout/backups/` 保留了每次升级前后的数据库逻辑备份。如需回滚上一版（不删除数据卷）：
```bash
ls -lt /opt/workout/releases/
cd /opt/workout/releases/<上一个releaseId>
bash ./upgrade-server.sh --database-approved /opt/workout/releases/<上一个releaseId>
```
