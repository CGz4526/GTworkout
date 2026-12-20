# Workout 项目协作规范

## 2026-12-20 多机发布与共驻服务器架构入口（必读）

- 生产发布指南与双机独立 SSH 密钥配置教程统一见 **`infra/DEPLOY_GUIDE.md`**（不含任何密钥或密码）。
- 一键发布脚本：**`infra/deploy-release.ps1`**（支持 `-Version`、`-WithServer`、`-KeyPath`、`-DryRun`，若新电脑无本地基线会自动从服务器激活版本拉取非涉密脚手架）。
- 宿主机 `nginx` 现统一占用 `0.0.0.0:80/443`，同时托管 `gtworkout.top`（反代至 `https://127.0.0.1:8443`）与独立记账项目 `money.gtworkout.top`（`suishouji.service`，`http://127.0.0.1:3001`）。**严禁**给 `start-server.sh` / `upgrade-server.sh` 传 `--publish`，**严禁**改动 `money.gtworkout.top` 与 `suishouji.service`。
- HTTPS 续期已切换为宿主机 Nginx `webroot`（`/var/www/html`）+ `infra/renew-server-tls.sh deploy` 热重载，无 `pre`/`post` 停容器钩子。

## 2026-11-01 手机切页卡顿修复

本批按用户反馈修正既有动效缺陷，不重设计页面：`useWorkspace.ts` 将只读 liveQuery 提升到 AccountProvider 共享，结果携带账号标识防止跨账号复用；不改缓存 schema、写入或同步。`motion.ts` 等待工作区就绪，仅对可见且尺寸受限的内容块入场，保持导航和 sticky 页头稳定。验证沿用合成环境，证据放 `.cache/ui-review/` 唯一批次。生产发布仍单独确认，本批尚未授权上线。

## 2026-10-31 全站动效实施与发布授权

用户已确认 `docs/app-motion-plan.md`：批准实施，验收后仅前端上线。`src/components/MotionLayer.tsx` 统一 Portal 弹层、原生模态框与退出保留；`src/lib/motion.ts` 管原生动画、导航/折叠过渡及嵌套滚动锁。不新增运行依赖，不改训练、保存、同步、推送或数据库语义。页面不以路径 key 重挂载；身份切换立即卸载旧内容。隔离合成验收与截图沿用 `.cache/ui-review/app-motion-20261031/`；生产发布前备份，仅升级 Web，保留 server/db、密钥、历史和旧版本，不自动清理。

## 项目定位与当前状态

- 新阶段入口：`docs/server-managed-training-plan.md`；用户已要求推进实现，并单独批准隔离测试库新增表与独立账号缓存。首版交接见 `docs/training-v1-handoff.md`，不把剩余设计视为已实现；当前运行库、旧WorkoutDB及正式发布仍不在本轮切换范围。
- R1 细化稿位于 `docs/contracts/r1-training-api.md`、`r1-training-migration-review.md`、`r1-local-sync.md`。SQL 仅作为 Markdown 审阅片段，不放入自动扫描目录；本轮继续授权覆盖方案细化，不执行迁移。
- R2 `server/src/main/java/io/github/cgz4526/workout/workouts/` 存训练写模型输入、控制器、聚合事务与导入；测试按同名包及现有根级IT组织。该目录不与既有快照 `training/` 混用。
- R2后续用户已单独批准隔离测试库新增训练表及独立账号IndexedDB；当前运行开发库不迁移。`docs/contracts/r2-training-schema.sql` 是可执行审阅SQL，仅由专用隔离验收入口显式加载，不在Flyway目录自动应用。`src/data/` 管账号缓存和仓储，`src/sync/` 管持久队列；新缓存使用独立库，不改变WorkoutDB四表及迁移。运行证据留忽略目录，目录不定期自动清理。
- 手机验收准备沿用独立测试库；BrowserAcceptanceEnvironment的`--phone-verification`只允许训练首版模式，使用Secure测试Cookie、页面测试标识和最长120分钟生命周期。临时HTTPS隧道需单独确认外部访问范围后才能启动；不修改防火墙、系统证书或现有站点。`.tools/cloudflared/<发布版本>/`仅存官方校验的便携工具，不安装服务或修改PATH，清理仍需确认。`docs/phone-verification.md`保存实机步骤，测试结果不能以桌面窄屏替代。
- 用户已批准本次独立环境最长两小时的Cloudflare随机HTTPS入口，仅合成数据；手机为iPhone/iOS。`infra/start-phone-tunnel.ps1`只连接phone-preview-current.json登记且带测试标识的回环入口，凭进程句柄管理本次cloudflared，不暴露8088或其他服务，不修改真实站点。证据写`.cache/phone-tunnel/<唯一批次>/`，不记录用户真实密码或训练内容。

- 当前已实现：React + TypeScript 本地优先 PWA，Java 会话账号、版本化云备份、持久任务、只读训练投影与查询，以及 DeepSeek 教练任务、草案确认与本地模板应用。本地训练数据仍保存在浏览器 IndexedDB。
- 后续目标：保持现有训练体验，增加 Java 后端、版本化云备份、训练分析与教练 Agent，作为后端简历项目。
- 实施方案入口：`docs/backend-implementation-plan.md`。方案中的模块、接口与表结构均是设计，不能视为已经实现。
- 现有前端细节及历史约定见 `CLAUDE.md`；其部署说明不能替代用户对正式发布的单独授权。

## 约束先行

- 新目录先在本文件或其目录规范中说明用途、命名和清理规则，再新增实现。
- 大改动先出方案并由用户确认；结构变化先改文档，再改代码。
- 保留用户已有未提交修改，不覆盖、不回滚。本轮开始前已有 `CLAUDE.md`、`src/db/index.ts` 修改。
- 默认中文沟通，代码、命令及标识符使用英文。

## 必须单独确认的操作

- 2026-10-30用户确认personal-usage-polish-plan.md五项并批准隔离验证后上线：类型标签、30天持久登录、历史修订/详情、轻动效及月历状态。复用V1–V6不新增schema，不改密码或模型密钥；shared/SessionCookieConfiguration.java配置现有会话Cookie；workouts/历史修订复用training_mutation事务与版本校验；src/lib/calendarDays.ts维护纯日期分类，账号缓存新增JSON属性不升级schema。测试/截图沿用独立合成环境与忽略目录，不改真实历史作为验收。

- 2026-10-29用户单独批准unified-account-resources.md中的V6账号资料表、账号缓存v2及资源队列，隔离验证后更新120.48.174.63生产与网站，并补充导入指定旧备份的7个模板/31条体重，冲突不覆盖。照片附件不在本次V6内。workouts/AccountResourceService、AccountResourceController保存账号资料实现；src/data/accountResources.ts保存账号资料缓存/队列，无自动认领旧库。

- 2026-10-29用户确认正式域名为gtworkout.top、备案号京ICP备2026044533号-2，并批准本次120.48.174.63服务器workout-prod新库V1–V5初始化、生成并保护数据库密码、可信HTTPS证书签发安装及必要官方证书工具/续期配置和公开启动。不改本机库、不导入旧数据、不启用真实模型；生产密码仅服务器root可读文件，禁止.env与回显。服务器部署运行脚本和证书续期钩子沿用infra目录，部署证据沿用.cache/server-release唯一版本目录；不得删除已有卷或版本。

- 2026-10-19用户单独批准：将训练五表整理为Flyway V5并在隔离PostgreSQL验证；服务器执行仍需另确认。V1–V4不变，隔离验收和手机预览改用正式迁移，不再重复手动加载审阅SQL。此后发布包携带V5，未经服务器迁移批准不得启动该包的后端，即使训练写开关关闭也会触发Flyway。

- 删除文件、目录或 Git 历史。
- 修改 `.env`、密钥、token、CI/CD 配置。
- 数据库 schema 变更或数据迁移，包括执行新服务的建表迁移。
- `git push`、`git rebase`、`git reset --hard`、强制推送。
- 安装全局依赖、修改系统配置、安装 Docker 等系统级软件。
- 正式公开部署或发布。
- 方案批准不自动替代上述操作的具体批准。先提供可审阅的设计与影响范围，再请求对应操作授权。

## 目录与命名

- 2026-10-29用户批准统一账号改造并精简趋势。src/data/accountContext.ts定义全站身份/同步上下文，src/components/AccountProvider.tsx管理身份生命周期及后台同步，AccountControls.tsx管理“我的”登录。所有普通训练入口逐步接入现有账号仓储；旧WorkoutDB只保留兼容/导出，不覆盖。趋势只保留月历、六周频率、体重主视图及折叠分析，不改统计口径。新增模板/体重/附件服务端结构另行审阅和批准，不因前端改造自动迁移或公开发布。

- 2026-10-21用户明确要求将本机工程上传为独立GitHub仓库`CGz4526/GTworkout`，保留原`workout`纯前端仓库不动。本次范围为源码审阅、本地Git初始化与提交、创建新仓库及首次推送；不部署站点，不执行数据库迁移，不修改CI/CD或凭据。发布排除缓存、工具、依赖、构建产物、真实备份及密钥；上传审阅和脱敏证据放`.cache/github-publication/<唯一批次>/`，不自动清理。GitHub登录由用户在官方交互中完成，不在聊天或文件中收集token。

- 百度云远程接入：用户已单独批准安装Docker/Compose及创建本项目专用SSH密钥。专用私钥保留本机用户的`.ssh/`目录，使用唯一文件名并限制访问权限，不复制到仓库或服务器；服务器仅添加公钥。`.cache/remote-access/`保存已核验的主机公钥、连接元信息及脱敏执行证据，不记录密码、私钥或真实业务数据。主机指纹以用户从云终端提供的值为准；数据库迁移、正式发布及其他系统变更仍需对应授权，文件清理需确认。
- 百度云部署准备：`infra/compose.server.yaml`、`infra/nginx/server.conf.template`和`infra/*-server*.sh/ps1`管理单机发布包、TLS配置与备份操作；不替换现有本机Compose或Nginx配置。`.cache/server-release/<唯一版本>/`保存不含凭据的配置、镜像归档和摘要；`.cache/server-check/<唯一批次>/`保存合成TLS证书及隔离配置检查证据，证书不安装到系统信任库。服务器只暂存文件/导入镜像，不运行项目容器；暂存路径为`/opt/workout/releases/<唯一版本>/`，业务数据库、TLS私钥和备份分别规划在专用卷、`/opt/workout/tls/`、`/opt/workout/backups/<唯一批次>/`，本轮不创建后三类真实数据。`docs/contracts/server-deployment-review.md`是迁移/运行配置审阅入口；SQL保留审阅状态，不放Flyway扫描目录，不因打包而执行。公开绑定、生产凭据、建表与定时任务仍须单独批准。
- 前端重设计先交付`docs/frontend-redesign-plan.md`与本会话可写visualizations目录中的交互原型，获用户确认后再替换正式页面。原型仅合成数据、内存交互，不访问API、IndexedDB或真实账号；`.cache/ui-review/<唯一批次>/`保存原型渲染与检查证据，不自动清理。不因UI改造调整数据schema、统计语义或生产部署，未实现能力不得画成已可用功能。
- 2026-10-17用户明确要求“现在开始写代码”，授权按精简方案替换正式React表现层。`src/components/DailyWeight.tsx`管理本机每日体重交互，`src/lib/workoutPresets.ts`定义六部位预设及显式添加，只有用户开始或编辑预设时才新增本机模板/缺失动作，不自动播种、不覆盖用户模板；沿用现有四表、日期、归一化与训练保存入口。未授权的统计口径调整保留原定义，数据库、凭据、生产发布仍按红线处理。
- 2026-10-17后续修订：用户要求用原“我的模板”替代自动部位预设、先预览编辑再开始、统一模板工作组为1并支持热身组。首页不再调用workoutPresets；旧实验模板保留在管理页不删除。`src/lib/templateWorkout.ts`管理模板配置编辑和事务启动；TemplateItem可选warmupSets只用于现有JSON条目，0–10、缺省0，不改Dexie schema或备份版本，不改既有sanitizeItem语义。用户明确授权将本机模板defaultSets统一为1的正常配置编辑，通过显式页面按钮执行一次，不在启动时自动迁移，不改变训练历史和正在进行的训练。测试使用独立origin和合成记录。
- 2026-10-17训练录入修订覆盖上条热身缺省值：新展开动作warmupSets缺省1、显式0仍可不热身，不自动修改历史或已展开的训练。`src/lib/workoutEntry.ts`保存纯函数：热身前置增删、同动作空白后续组继承重量、按动作名确定重量输入初始模式。NumberWheel仅对命中的训练重量使用键盘优先，次数/RPE/休息保持既有模式；不增加schema或训练字段。验证使用独立合成环境，用户正在训练的页面不刷新、不自动补组。

| 路径 | 用途与约定 |
|---|---|
| `src/` | 现有前端。页面用 PascalCase；工具与客户端用 camelCase。新后端请求集中在 `src/api/`。 |
| `public/` | 随前端发布的公开资源，禁止存放备份、凭据或测试数据。 |
| `docs/` | 架构、实施计划、接口与验收说明；文件名用 kebab-case。保留有效设计，废弃设计先标注状态，删除需确认。 |
| `server/` | Maven Java 工程，根包 `io.github.cgz4526.workout`，按业务模块组织；完整验证运行 Maven Wrapper verify。 |
| `infra/` | Docker、反向代理和本机运行脚本，不存放真实凭据；职责见 infra/README.md。 |
| `tests/`（按需创建） | 新增跨端契约与端到端用例；夹具只用合成数据，不复制用户真实备份。 |
| `.workbuddy-ai/` | 已有本地回归、截图和工作资料，沿用现有结构；禁止批量扫描浏览器 profile 或输出敏感内容。 |

- 不创建无业务实现的空模块或占位接口。
- 构建产物、下载的工具、临时文件和运行数据须忽略提交，清理前确认；不在 `public/` 或 `docs/` 下堆放临时产物。
- 不新增真实 `.env` 文件。运行时凭据由用户通过环境变量或部署环境注入。

## 数据与兼容性

- 2026-10-19用户要求注入近期模拟训练以预览效果：仅在独立回环端口5209的演示origin写入合成记录，5197不操作。`.cache/ui-review/recent-demo-20261019/`存演示HTML入口、数据夹具与启动证据，页面入口先检查训练/体重为空后用新增事务装载，不clear/put已有记录；训练与模板名称统一标注“演示”。入口不进入src/public或生产构建，数据留本机，不自动清理。使用完成仍按现有删除红线处理。

- 2026-10-19用户要求重新设计训练频率展示：`src/lib/trainingFrequency.ts`按本地日期汇总最近六个自然周的训练天数，区分仅力量、仅有氧、同日两者都有，日内去重；本周仅截至今天，完整周均值不混入本周。仅替换频率卡，不改变体重、容量或其他既有统计规则；`tests/contracts/check-training-frequency.mjs`用合成边界数据验证，无数据库写入。

- 训练计时、逐组记录、本地保存不依赖后端与模型服务。
- 第一版不做多设备双向同步，不由后端自动覆盖本地库。
- 不修改现有备份格式、Dexie schema、归一化逻辑或统计口径，除非单独说明、获批并完成相应验证。
- 本地日期统一使用 `src/lib/date.ts`；每日体重以 `weights` 为准，`session.weight` 保留兼容用途。
- 有效组与容量统一使用 `src/lib/set.ts` 的语义。Java 实现必须用共享夹具验证一致性。
- 历史快照保持不可变；查询用户身份来自服务端认证上下文，不信任客户端或模型传入的用户 ID。
- 凭据、密码、训练照片、完整备份和模型完整上下文不进入代码、提交或普通日志。

## 验证规则

- 纯文档变更：检查内容、链接、格式和 diff，无需构建或浏览器回归。
- 前端类型或逻辑变更：运行 TypeScript 检查，并按 `CLAUDE.md` 跑受影响的回归组；布局变更还需实际查看页面。
- Dexie 迁移、备份导入导出、归一化边界变更：先说明数据风险，按 `CLAUDE.md` 约定获用户确认后运行全量回归。
- 后端实现后：使用 Maven Wrapper 的 `verify`；涉及 SQL 时用真实 PostgreSQL 集成测试，不能以 H2 替代兼容性验证。
- Docker 环境不可用时只能报告静态配置检查，不能宣称容器启动验证通过。
- 不通过忽略测试、注释错误、默认返回假成功等方式通过验证。

## 实施边界

- 当前授权覆盖 P0–P3 工程及本项目专用库的兼容新增迁移、隔离测试库；不得覆盖现有备份或浏览器数据。
- 下一阶段按实施方案逐段确认完成标准；数据库、凭据配置、系统安装及发布仍遵守上方红线。

## 2026-10-16 P0 实施补充（覆盖旧阶段状态）
用户已批准开始 P0，版本以本机为准：Java 17、Spring Boot 4.0.8、Maven Wrapper 3.9.9。server/ 为后端，验证 .\mvnw.cmd verify；target/ 忽略。infra/docker/ 存构建文件，infra/nginx/ 存代理配置。docs/adr/ 用 NNNN-topic.md，docs/contracts/ 存设计，docs/verification/ 用 YYYY-MM-DD-topic.md 保存验证。src/api/ 为同源客户端。新目录按阶段创建，无空模块。 .tools/、.cache/ 为忽略的工具与缓存，清理需确认。数据库和其他红线仍需单独批准。

## P1 准备阶段

- 用户已要求继续推进；数据库操作获批前只提交设计与不访问数据库的输入规则。
- server/src/main/java/io/github/cgz4526/workout/identity/ 存账号规则，backup/ 存上传校验与备份规则；对应测试按同名业务包组织。
- docs/contracts/p1-migration-review.md 存具体 SQL 审阅稿，不放入 Flyway 自动扫描目录；未批准不得复制为可执行迁移或连接数据库执行。
- docs/contracts/p1-api.md 存账号、文件上传、错误、配额与会话契约。后续实现遵循该契约，偏差先改文档。

## P1 落地授权与结构

- 用户明确授权：只要不影响现有数据即可直接执行。允许本项目新建库与隔离测试库初始化、Flyway 迁移；其他已有库及 IndexedDB 保持隔离。
- server/src/main/resources/db/migration/ 按 V{N}__{snake_case}.sql 命名；已应用版本不可修改，不提供 clean/repair/删除数据脚本。
- identity/、backup/ 内按 controller/service/mapper/model 实际职责组织，不建立空接口层；MyBatis SQL 使用参数绑定，资源查询必带 user_id。
- server/src/test/ 的 SQL/会话/并发测试使用 Testcontainers PostgreSQL，与开发数据卷不共享；容器由框架按测试生命周期回收，不执行清理现有容器或卷的命令。
- infra/ 下的本地启动脚本仅在进程环境生成新项目数据库凭据，不回显、不写 .env；已有数据卷必须由用户提供原凭据，禁止自动重置。

## P2 执行范围

- 用户已要求测试通过后继续，沿用“不影响现有数据即可直接执行”的授权。按既定 P2 方案新增持久任务、只读训练投影与查询，不覆盖本地历史或原始备份。
- jobs/ 存任务状态、租约、领取与有界执行器；training/ 存投影构建、统计和 API。jobs 只调用 JobHandler，不依赖训练实现；controller 不直接使用 Mapper。
- V3 只新增任务/投影表并扩展备份状态约束，保留所有已有备份字节；旧备份由用户明确发起分析，不自动转换。
- docs/contracts/p2-processing.md 是状态机和统计契约；server/src/test/resources/contracts/ 存合成共享夹具；tests/contracts/ 存 TypeScript 参考检查。夹具不含真实数据，构建产物留在忽略目录。
- P2 复验使用 Wrapper verify、npm run build/lint、跨端夹具检查与本项目 Docker 冒烟；不操作其他库、容器或卷。

## 后续交付与恢复演练

- docs/delivery/ 保存每批简要说明，命名 YYYY-MM-DD-NN-topic.md，记录完成项、实际验证、遗留项与下一步；docs/progress.md 维护阶段总览。保留历史记录，清理需确认。
- infra/restore-drill.ps1 只读导出带 workout/db 标签的唯一运行中数据库，恢复目标只能是脚本新建、无网络与宿主端口、使用临时内存数据目录的演练容器。不得接受已有恢复目标，不得向源库执行恢复或清理。
- 一致性校验与导出共用 PostgreSQL 导出快照，避免正常会话更新导致误报。演练容器只由本次脚本按唯一标签校验后回收，不删除现有容器或数据卷。
- 归档与校验清单仅放忽略目录 .cache/recovery/<唯一批次>/，不记录账号、原文件或会话内容到普通日志；归档含敏感数据，不提交，后续清理需确认。本机演练不代表异地备份或生产灾备。

## P3 执行范围

- 用户已明确要求继续 P3，授权 DeepSeek 接入及最多 10 次合成数据真实联调，沿用不影响现有数据的授权。凭据只允许运行时注入，不写入文件或日志。
- assistant/ 存快照绑定工具、模型适配、预算、草案校验、任务与确认业务；对应测试使用合成输入/本机模拟模型。docs/contracts/p3-assistant.md 为本机执行契约。
- V4 仅新增 agent_run、plan_draft，不修改既有迁移、原始备份或投影。完整动作库从已鉴权的 READY 原文件提取必要字段，不把历史动作列表冒充完整库；不发送备注、照片或完整备份。
- Agent 独立单并发执行器；调用中断/超时终止，不自动重放付费请求。确认草案和本地应用均幂等，不升级 Dexie schema，不覆盖已有模板。
- server/src/test/ 下 P3LiveProbe 是显式执行的真实模型演练入口，不在默认 verify 自动运行；只接受标准输入凭据，使用自己的 PostgreSQL 与合成夹具，整批请求硬上限 10，证据仅写忽略目录 .cache/。用户已明确允许本次使用所给密钥，后续仍建议轮换。

## P4 验证与交付范围

- 用户要求继续推进，先完善既定 P4 验证，不改数据库 schema、凭据配置或公开发布。本批不新增真实模型调用，既有 10 次联调预算已耗尽。
- server/src/test/ 下 TestApplicationProcess 统一管理仅连接自身 Testcontainers 数据库的测试 JVM；P4RecoveryIT 使用全新的源/目标 PostgreSQL，验证逻辑归档恢复后的应用启动、会话、重新登录、统计、下载和草案确认。
- 恢复测试只使用合成数据；已确认草案和过期任务由明确的测试夹具构造，不将其宣称为真实模型生成。不得读取当前项目数据库、浏览器 profile 或容器中的模型密钥。
- 归档与测试进程日志写入忽略目录 server/target/ 的唯一演练目录，按需保留；测试只回收自己创建的容器与 JVM，不删除用户已有文件、目录或数据卷。
- P4LoadProbe 是显式执行的合成负载入口，不随默认 verify 自动运行；限定 30/365/2000 次训练、最多 80000 组，读取并发 1/2/4/8，每档 64 请求。仅创建自己的数据库/JVM，不连接当前服务，不含真实模型调用；原始结果与查询计划写 server/target/ 唯一目录，不能据此宣称生产容量或性能提升。
- P4RollbackProbe 为显式后端兼容回退探针：仅在自己的 V4 测试库中运行当前 JAR→本机历史 P2 JAR→当前 JAR，不降级数据库；历史 JAR 从本机旧镜像只读提取到忽略目录，不下载或覆盖当前镜像。只创建/按唯一标签回收本次提取容器，不操作运行中的服务。该演练不能代表任意历史版本或完整前端回退。
- server/src/test/resources/contracts/assistant-scenarios.json 保存固定 30 场景合成评测输入及预期；AssistantScenarioEvaluationTest 使用真实引擎/工具/规则与脚本模型执行，报告写 target/assistant-eval-<UUID>/。离线通过率与真实模型建议质量严格分开，不以模拟结果充当真实评测。
- src/api/cloudSession.ts 管理页面内会话失效代号及无敏感内容的跨标签通知；失效后的迟到响应不能回填云页面。tests/contracts/ 的会话检查只使用内存 fetch/事件夹具，不访问浏览器或网络，不能替代浏览器验收。
- 用户本轮明确新增最多 30 次 DeepSeek 请求，AssistantLiveEvaluationProbe 使用独立 .cache/assistant-live-eval2-budget.txt 累计且不重置旧 10 次预算。真实服务上下文执行 6 个生成场景及 8 个请求拒绝场景；其余故障/非法输出场景仅做离线注入，不伪称真实模型必然产生那些错误。凭据仍只用标准输入与进程内存，数据只用隔离合成夹具。
- 新增预算剩余部分可对 A01/A02/A06 增加多动作变体，仍受同一 30 次累计上限控制；不同变体单独保存报告，不覆盖已有结果。infra/rebuild-web.ps1 仅重建并更新 web 服务，通过现有项目数据库容器在内存复用 Compose 所需密码；不读取模型密钥，不更新 server/db，不写 .env。
- tests/contracts/review-assistant-samples.mjs 显式审阅已留存的两份合成真实模型报告，不访问网络或当前数据库；复算计划约束并输出动作覆盖、跨日重复和请求预算指标。派生结果写忽略目录 .cache/，公开文档只保留脱敏汇总，不将这些指标称为训练效果或专家评分。
- infra/check-web.ps1 对本机已构建的 web 镜像创建带唯一标签、无网络/宿主端口/数据卷的临时容器，检查 SPA 深链、静态资源 404 和缓存头；仅回收本次容器，证据写 .cache/。该检查不访问用户浏览器，不能替代 PWA 真实离线/更新验收。
- P3IntegrationIT 的 HTTP 验收覆盖跨账号读取/确认/创建拒绝、同一幂等键在两个账号的并发提交，以及草案并发确认。只使用自身 PostgreSQL、合成账号与 Mockito 模型；并发等待必须有截止时间，不对当前项目服务发送请求，不产生真实模型费用。
- infra/fresh-deployment-drill.ps1 使用现有本机镜像与唯一 Compose 项目名做空库部署验收；覆盖配置必须清空宿主端口与命名卷，数据库只挂 tmpfs，模型凭据显式置空。配置与容器归属检查通过后才能启动/回收，只操作本次项目，不安装工具或修改当前 workout 服务；临时覆盖配置和脱敏报告保留在 .cache/ 唯一目录，凭据仅在进程内，清理这些文件仍需确认。
- 浏览器验收只通过获准的页面操作；.cache/browser-acceptance/ 保存合成上传夹具和带批次前缀的页面截图，禁止复制真实备份、记录凭据或读取浏览器 profile。允许创建一套专用合成云账号/备份，保留测试数据并记录占用，不自动删除或导入本地历史；未获得新预算前不创建付费 Agent 任务。
- BrowserAcceptanceEnvironment 是显式启动的测试环境，不随 verify 自动运行：仅使用独立 Testcontainers PostgreSQL、当前 dist、回环随机端口和唯一会话 Cookie，ModelGateway 固定为 SCRIPTED_NO_REAL_MODEL。临时 HTTP 入口只代理本次 Java 服务，禁止代理当前项目服务；可通过标准输入暂停/恢复自身入口以验收站点不可达时的 PWA。只回收自身进程/容器，不增加生产配置、隐藏测试接口或真实模型请求。元信息与合成页面证据写 .cache/browser-acceptance/ 唯一批次；浏览器数据仅用 UI 新增，不覆盖既有 origin 数据。
- .cache/delivery/ 保存本机源码交付快照、SHA-256 清单和脱敏验收汇总；压缩包只包含明确允许的源码/公开资源/构建配置/文档，不包含 .env、.claude、.cache、数据库归档、浏览器备份、node_modules 或私有模型报告。版本以带唯一批次的快照及摘要标识，不自动 Git 提交、推送或公开发布；归档清理需确认。

## 2026-10-30 视觉系统第二轮设计准备

用户要求调研uipro-cli与React Bits并优化整体UI。本轮先制作docs/visual-refresh-plan.md与已授权visualizations目录中的独立交互原型，确认后才改正式页面和生产。`.cache/ui-review/visual-refresh-20261030/`保存官方上游设计检索脚本/CSV、版本信息、检索输出及原型截图；上游文件只作为审阅后的设计参考，不安装全局CLI、不覆盖已有技能或项目配置，不传入真实数据，清理需确认。原型只含合成训练与内存状态，不连接账号、API、IndexedDB或生产站点。图标采用统一SVG视觉规范，优先选取Phosphor Duotone并保留MIT许可，第三方组件若落地须审阅源码、许可与依赖后再选用。

### 2026-10-30 浅蓝主题实施确认
用户确认保留原型布局，主色改浅蓝；历史力量/有氧分别使用重点色完整边框，休息中性。本轮授权覆盖本机正式表现层，未授权生产发布。src/components/AppIcon.tsx集中选定Phosphor Duotone内嵌SVG，不增加依赖；docs/phosphor-icons-license.md保留MIT许可。样式在现有规则内整理，复用共享令牌，不改数据/接口/统计/同步及训练控制逻辑。隔离合成环境验证，不操作用户正在训练页面。

### 2026-10-30 浅蓝主题上线批准
用户明确要求“可以的，上线吧”，批准已验收浅蓝前端发布到gtworkout.top。本次使用独立Web修订包，升级前备份，仅重建workout-prod的web服务并保留旧镜像；不重建server/db、不迁移schema、不改密码或模型配置。发布证据沿用.cache/server-release/，不清理原版本和数据。

### 2026-10-30 训练录入与休息缺陷修复
用户要求修复离开训练页后休息浮层丢失、完成勾选叠加方形底，以及加组时选择继承上一组或输入新重量。src/components/OngoingRest.tsx在普通导航页展示原设备进行中训练的本机休息；accountTraining.ts保留云刷新未携带的休息结束时间，复用现有meta表按weight-origins:<sessionId>记录组重量来源（自动/手动/独立空白），不新增schema、不改变备份格式或服务端字段。workoutEntry.ts增加带来源的纯函数，旧未知来源重量按手动保护；新增组可继承最近上一组或独立输入，完成/手动组不自动覆盖。测试仅独立合成环境，本次修复未包含生产发布授权。

### 2026-10-31 用户改动审阅与发布
用户要求检查其最新代码并上线，授权修正审阅发现的问题后发布兼容Web更新。`.cache/review/<唯一批次>/`保存改动前指定源码快照及脱敏检查结果，不复制凭据/真实数据，不自动清理。历史自动保存继续使用版本/修订保护，不允许取最新版本号盲写；保存串行化并保留最后草稿，身份切换后不补写旧账号。继续历史训练以新ID复制为新训练，原完成记录不变；不以本机ACTIVE覆盖云端COMPLETED，不新增schema。生产仍只更新Web，发布前备份、保留旧版本和server/db容器；数据库、凭据及系统配置变更不在本次范围。

### 2026-10-31 手机趋势与手臂模板优化
本批修改月历边框/今日标识与训练频率图专用配色，不改统计语义。accountResources.ts新增显式合并二头训练/三头训练操作，使用现有资源与队列事务，新建手臂训练并归档原模板（保留完整内容）；账号已存在同名手臂模板或资源冲突时拒绝覆盖，不自动执行或修改旧WorkoutDB，不新增schema。Templates页提供合并入口，合成验收沿用忽略目录；生产发布需对应授权。

用户后续明确批准本批上线并合并账号模板；仅升级gtworkout.top前端，备份并保留旧Web镜像，server/db不重建。通过现有账号模板编辑/资源同步合并与归档，不直接SQL修改、不迁移schema、不改训练历史。

### 2026-10-31 历史编辑与按部位选动作
用户要求优化历史编辑字体/表单与编辑、训练中的按部位添加动作。src/components/ExercisePicker.tsx集中账号动作库的部位筛选/搜索/选择弹层，src/lib/exerciseSelection.ts定义动态部位、稳定排序和过滤纯函数，保留自定义部位与训练自建动作能力。AccountSessionDetail.tsx添加/替换只在明确选择后修改，取消不写；保留自动保存/版本保护与既有组字段。历史编辑样式限.record-detail，沿用主题令牌，无schema/统计/同步改动。合成截图与验证沿用.cache/ui-review/，生产发布仍单独确认。

用户后续明确批准本批历史编辑/分类选择器上线gtworkout.top；发布前备份，仅Web更新并保留旧镜像，server/db不重建、不修改训练数据。

### 2026-10-31 全站紧凑编辑系统方案阶段
用户要求全面优化编辑页面、强化力量月历与力量/有氧历史完整边框并补上线指导。本轮先提供docs/compact-editor-plan.md、docs/deployment-quickstart.md和既有visualizations目录内compact-editors.html合成原型，确认后再实施正式React。参考已审阅UI UX Pro Max检索数据及官方规范，不安装全局依赖，不改系统配置；截图沿用.cache/ui-review/compact-editors-20261031/，不自动清理。拟新增src/components/FormControls.tsx复用紧凑字段/数字步进样式（实施后才创建），不改变输入校验、队列、schema、统计或用户配置。上线指南供后续agent复用已有pwsh及Web修订流程，不能作为生产发布授权。

用户已确认全站紧凑编辑方案并明确“可以，上线吧”。训练概览保留原底色，仅加重力量边框/数字，有氧在相同基础上叠加左上角标记；不使用实心蓝底或独立紫色日历风格。批准验证后仅Web发布，备份并保留旧版本，不迁移schema、不重建server/db、不改真实训练。

### 2026-10-31 历史新增组完成状态
用户要求历史编辑新添组默认已完成。accountTraining.ts历史修订入口按已存在的稳定组ID区分新旧，仅新组默认completed=true；原未完成/已完成组均保留，训练进行中的新增组仍未完成。无schema、备份或历史批量迁移，测试使用隔离合成记录，公开发布另确认。

用户后续单独批准本批历史新增组默认完成修复上线，仅备份后更新Web，不迁移schema、不改既有组状态，不重建server/db。

### 2026-10-31 逐组切换热身标记
用户要求用组号flag切换正式/热身，取消单独热身增删入口。workoutEntry.ts新增纯切换函数，仅改warmup，不改稳定ID、顺序、重量/次数/RPE/完成状态；普通追加不重排中间热身组。ActiveWorkout和历史编辑使用统一按钮，通用增删覆盖两类组，兼容旧详情同步适配。模板页移除独立热身步进器，保留原warmupSets配置及摘要，实际组类型在训练内切换；不新增模板任意逐组字段，不改schema或统计定义。测试仅隔离合成记录，发布仍另确认。

用户后续单独批准组号切换热身/正式及移除独立热身增删的前端上线；仅备份后更新Web，保留旧版本及server/db，不改变已有模板配置或schema。

### 2026-10-31 一键加组
用户要求继续简化训练加组，覆盖此前“加组先询问继承或新重量”的交互：ActiveWorkout普通加组直接调用既有appendWorkoutSet继承实际上一组重量/次数，记录auto重量来源，不弹确认或自动打开输入器；修改重量仍点数值。保留组号热身切换，训练新增组未完成，历史新增组已完成规则不变。只移除组件内弹窗代码，不删除文件、不改schema，验证隔离合成环境，发布另确认。

用户后续单独批准一键加组前端上线，备份后仅更新Web并保留旧版本，server/db和已有训练数据不变；静态合成原型同步移除旧热身增删/加组提示，避免与正式交互混淆。

### 2026-10-31 历史归档与动作库清理设计
用户要求修复左右滑删除、清理未知/精确同名动作、去除加减按钮套框和首页部位图标。docs/contracts/library-cleanup-archive-review.md为V7归档设计审阅入口；审批前不放Flyway/不执行变更。拟在workouts/增加LibraryCleanupService处理账号级预览/原子归档，历史/动作归档保留记录与外键，API鉴权/version校验；src/data/accountArchive.ts保存正常API归档请求，src/lib/templateBodyPart.ts统一模板图标规则。审计只读、只当前账号必要元信息，忽略证据沿用.cache/review/；数据/生产变更仍需具体批准。

用户已单独批准审阅稿V7、隔离验证后更新正式后端/前端及账号39项归档清理，保留外键/历史，不自动改模板；实际数量/引用变化即停止清理。允许V7正式迁移，db容器与卷保持，发布前备份。


### 2026-10-31 V7归档上线与清理完成

用户已明确批准V7、验证后生产server/web更新及39条账号动作归档。V7只新增live_session/live_exercise.archived，列表接口保留归档标记供缓存同步；src/data/accountArchive.ts在线确认版本后归档，未同步草稿标冲突并保留，不能用旧响应复活。LibraryCleanupService按账号锁/指纹/模板及ACTIVE引用检查原子执行；历史引用保持可读，既有历史动作可原位修订，新训练禁止引用已归档动作。正式c581df32已上线，db容器不重建；用户动作物理141项、归档39项、可用102项，模板与训练历史未改。后续清理仍需具体授权，不在登录或启动时自动执行。


### 2026-10-31 精简模板预览
用户要求预设模板预览不再调节组数/次数。TemplateDetail仅保留动作增删排序、休息配置及开始入口，概览仅显示动作数；保留原defaultSets/defaultReps/warmupSets配置，训练展开及训练内组数/次数编辑不变。不迁移数据，生产发布另行确认。

用户后续明确批准精简模板预览上线；已备份后仅Web更新为76b9a4e2，server/db容器、schema及现有记录保持。


### 2026-10-31 数字编辑滚动与逐组删除
NumberWheel在面板生命周期锁定body并恢复原滚动位置，输入聚焦preventScroll；ActiveWorkout逐组提供删除按钮，复用既有确认和稳定ID删除，保留至少一组，不改schema和数据格式。生产发布另确认。


### 2026-10-31 训练动作空组入口
训练页各动作录入区域常驻展开，避免聚焦索引或折叠状态隐藏添加组按钮；零组动作显示添加引导，不判定已完成。沿用appendWorkoutSet对空数组的支持，不自动补写历史/模板/正在训练的数据，不改schema。

用户明确批准上述滚动/删除组/常驻录入区域修复上线；隔离验收后仅Web更新9d56bc81，备份并保留server/db及旧镜像，不迁移schema。


### 2026-10-31 有氧重点色调整
用户要求有氧与力量更易区分。共享color-aerobic采用日间深暖橙/夜间亮橙，与频率图有氧色统一；月历保持已有底色和角标形状，历史保留完整边框，不改统计或数据。生产发布另确认。

用户明确批准有氧暖橙色上线；已备份后仅Web发布ef38d925，保留旧版本及server/db，不修改数据。


### 2026-10-31 动作默认热身及休息入场
新模板训练按动作名深蹲/硬拉/卧推（含常见英文名）配置1热身组，其余0；不重写模板存储或已展开训练。templateWorkout导出defaultWarmupSets，新动作缺省跟随规则，显式配置兼容。休息卡片用CSS短距离上浮/淡入/轻回弹并尊重reduced-motion，参考React Bits Animated Content，不加依赖。生产发布另确认。

用户批准默认热身与休息动效上线；验证后备份仅Web发布48ec9a72，不修改已有训练或模板存储。用户希望后续生产发布确认优先使用当前对话的交互提示框；工具可用时采用异步提问工具，仍需具体批准，不将偏好视为自动授权。


### 2026-10-31 iPhone后台休息推送设计
用户允许开始优化，先审阅docs/contracts/rest-push-review.md。拟新增restpush/后端模块及src/api/restPush.ts、src/components/RestPushControls.tsx、public/rest-push-worker.js，批准后创建；订阅/定时任务新增schema、VAPID密钥与生产发布分别按具体批准范围执行。禁止订阅endpoint、认证密钥进日志/备份导出或公开资源；推送正文仅通用休息提醒。证据沿用.cache/review/rest-push-唯一批次，合成订阅和模拟投递，不记录真实设备订阅。

用户已具体批准rest-push-review.md的V8两表、隔离验证后正式迁移、服务器生成保护VAPID密钥与运行时注入、通用外部推送、验证后server/web发布。允许新增restpush后端目录及同名测试，其他目录沿既有规范；不删除旧数据或修改已有迁移。

推送部署新增infra/prepare-rest-push-server.sh生成/校验已批准的服务器专用P-256密钥文件，infra/load-rest-push-server.sh只在进程中加载；包内只有脚本，密钥仅服务器/opt/workout/config，禁止复制到本机证据或发布包。对应测试restpush/按同名规范，纯Worker/客户端检查tests/contracts/check-rest-push.mjs。

后台休息推送已按批准上线c74a39de，后端镜像0b6f7e29、正式V8，db容器不重建；VAPID仅服务器root/0600，禁止后续Web-only更新重建server或覆盖key。真实iPhone权限由用户操作，实收/锁屏验收待用户回执，不能以模拟结果冒充。


### 2026-10-31 休息通知去重
用户iPhone确认可收到测试和锁屏提醒，但重复两条同名通知。页面在确认远端已安排同一结束时间后不再另发系统通知，保留前台声音及安排失败的本机提醒；自然到点只清理本机休息，不取消待投递服务端任务。Worker串行处理，并以提醒id/version在独立Cache API缓存去重，缓存只存有效期不存订阅或训练内容；无schema更改。公开更新另确认。

用户明确批准通知去重前端/Worker上线；已备份仅Web更新71a9d6f3，server/db、V8及推送密钥保持。iPhone重复通知修复待用户更新后回执。


### 2026-10-31 全站动效方案
用户确认重复通知已修复，停止该问题排查。全站导航/弹层动效属于多页面改造，先审阅docs/app-motion-plan.md及既有visualizations目录内app-motion-preview.html合成原型，确认后实施。拟src/components/MotionLayer.tsx集中弹层presence/Portal与路由入场控制，src/lib/motion.ts维护时长/曲线/减少动效规则；不改数据、接口、统计或训练保存。证据沿用.cache/ui-review/app-motion-20261031/，合成数据，不读取API/账号/IndexedDB；不自动清理。新增运行依赖或生产部署需具体说明/批准。


### 2026-10-31 全站动效发布完成

用户批准实施及验收后仅前端上线，已发布 `training-v1-20261031-b497f8e5`。MotionLayer/MotionDialog 使用 body Portal 和原生顶层，退出保留与嵌套滚动锁集中管理；页面不按路径 key 重挂载，身份切换立即卸载旧弹层。MotionInline 可对账号结果清除采用即时移除；原生 details 过渡由 motion.ts 管理。`tests/contracts/check-motion.mjs` 验证减少动态效果/取消清理/滚动锁；证据沿用忽略目录。仅 Web 更新，server/db 与 V8 不变，不因本批授权执行后续生产发布。


### 2026-11-02 A「训练驾驶舱」前端重写

用户明确“开始实现”后，按 `docs/cockpit-rewrite-plan.md` 从零重写表现层。范围：仅前端页面、样式与共享组件；不改数据 schema、同步协议、统计口径、用户数据或生产。工作区已有 v2 B1–B3 表现层被覆盖，`src/data`、`src/sync`、`src/db`、`src/api` 的保存/队列/身份隔离保持；旧文件不删除。React Bits 五项按 B 类参考效果自实现，不新增 motion/gsap/Hugeicons，不复制官方源码。趋势主图改为“当月日期 × 力训/有氧/休息”三行，不显示部位；休息只认显式 REST，未来日期不计。证据与快照在 `.cache/ui-review/a-cockpit-20261102/`（`source-before`、`source-before-b1`、原型与真实截图），忽略目录不自动清理。生产发布、迁移、删除仍需单独授权。


### 2026-11-02 B2 训练驾驶舱

`ActiveWorkout` 表现层替换为 A 驾驶舱：顶栏本周天数/组进度/计时、动作切换条、当前动作与上次成绩、大号重量/次数、RPE/热身、组轨道、Spring Check（`SetCheck`）、休息条（`RestPanel`），底部唯一主操作“完成本组/结束休息/结束训练/取消完成/加一组”。动作添加、替换、移除、排序、备注、结束与放弃保留；排序面板复用既有 Pointer/方向键逻辑。`OngoingRest` 改为紧凑全局休息条，并通过 `has-rest` 让页面主操作上移，避免遮挡。总结页去掉旧品牌头，补“查看历史记录”。修正 `startTraining` 覆盖模板显式 `warmupSets` 的问题；账号模式不足 1 分钟训练先显示“未记录”说明页，离开时再取消空训练，避免父级 gate 先卸载。不新增依赖、不改 schema/同步/统计。证据：`docs/delivery/2026-11-02-03-cockpit-b2.md`、`.cache/ui-review/a-cockpit-20261102/b2-shots/`。生产发布另确认。


### 2026-11-02 B3 紧凑历史与类型趋势

历史改为 `PageHead` + 本周读数/周条 + `Segmented` 类型过滤 + 日期 Sheet + 按日分组的三行卡片（标题+菜单 / 时长+起止 / 体重+饮食），力量完整粉边、有氧完整紫边、休息中性；`SwipeRecord` 抽出既有阈值逻辑并补拖动后抑制点击，菜单与滑动手势并存，删除二次确认。趋势主图按 `src/lib/trendBitmap.ts` 的自然周/自然月/近3月生成“日期 × 力训/有氧/休息”三行点阵，不显示部位；同日可双亮、训练天数按日去重、只认显式 REST、未来淡化；四态月历折叠保留，六周频率/体重/更多分析保留。范围上采用默认拆分：主图自然周期，体重/容量/部位继续滚动 cutoff，并在体重区标注；未改统计语义。体重底部主操作通过 `WeightSheet` 的 `showRow/requestOpen` 打开既有表单。新增 `Segmented`、`BitmapGrid`、`SwipeRecord`、`check-trend-bitmap`。不新增依赖、不改 schema/同步。证据：`docs/delivery/2026-11-02-04-cockpit-b3.md`、`.cache/ui-review/a-cockpit-20261102/b3-shots/`。生产发布另确认。


### 2026-11-02 B4 模板/动作库/我的/补录

`Templates` 改为 A 列表 + `SheetFrame` 新建/改名，保留合并手臂、批量工作组、删除确认和模板详情全部编辑/排序/开始逻辑；`TemplateDetail` 换 PageHead + 返回，固定开始条保留。`Exercises` 改为 A 搜索/横向部位 rail/动作列表 + `SheetFrame` 新增编辑，动态部位、归档与引用拒绝逻辑不变。`Settings` 重排为账号卡、模板/动作库入口、后台提醒卡、数据卡（导入/云备份/旧设备）、备案号与唯一底部主操作；`AccountControls`、`RestPushControls`、`TrainingImportPanel` 只换 A 外壳，登录/退出、推送状态/开关/测试、导入预览/确认/上传/提交与导出逻辑保留。`AddSession` 换 PageHead + `Segmented` 力量/有氧 + `ThumbDock` 唯一保存，保存与动作选择逻辑不变；`PreWorkout` 也换 PageHead/ThumbDock 外壳，动作与启动逻辑保留。`PageHead` 增加可选返回。`/cloud`、CoachPanel 仍只保留入口（Q6）；详情照片/训练体重仍为 Q3。未改 schema、同步、统计、队列或推送协议。证据：`docs/delivery/2026-11-02-05-cockpit-b4.md`、`.cache/ui-review/a-cockpit-20261102/b4-shots/`。生产发布另确认。


### 2026-11-02 B5 全链路、性能与收尾

对 11 个路由（今日/历史/趋势/模板/模板详情/动作库/我的/补录/自由训练/云服务/账号详情）完成 390/320 × 深/浅真实截图，全部无横向溢出；长模板名/长标题省略，PreWorkout/AddSession 空态可见。`Network.emulateNetworkConditions` 实测离线缓存与待同步：体重 72.4→73.2 离线保存显示“待同步 1”，恢复网络回到“已同步”。reduced-motion 下 Segmented/Swipe 过渡即时。CPU 1×/4×/6× 记录 `/history` 首屏 132/147/186ms、筛选点击 7.0/21.6/17.3ms、0 longtask；仅本机合成数据，不作生产承诺。`docs/frontend-feature-parity.md` 已更新 A 状态与未迁移页；旧组件 `CheckButton/DailyWeight/ModeRail` 无 import，`SessionDetail.tsx` 未路由，删除仍需单独批准，本批未删。保存失败（非离线）、同步冲突、身份切换、软键盘/安全区、PWA 安装态与 iOS 实机未在 B5 重跑；Cloud/Coach/详情仍为 Q6/Q3。未改 schema/统计/同步/数据。证据：`docs/delivery/2026-11-02-06-cockpit-b5.md`、`docs/verification/2026-11-02-cockpit-b5.md`、`.cache/ui-review/a-cockpit-20261102/b5-shots/`。生产发布另确认。


### 2026-11-02 A 驾驶舱前端生产发布

用户明确“允许发布”后，按发布旁路仅更新 Web：`training-v1-20261102-211f0df8`（上一版 `training-v1-20261102-7a58c611`）。`prepare-web-revision.ps1` 沿用已校验 server/db 基线镜像，`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存；服务器 `approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T023137Z-3kaTOTbW`，再仅 `up -d --no-deps web`，验证 server/db 容器与镜像不变、web healthy 后写入新 active-release。线上 JS `index-DTUwL6rq.js`/CSS `index-C3iM5J6o.css` 与本地 dist 哈希一致，`/`、`/history`、`/stats`、`/templates`、`/settings`、manifest、sw、资源均 200，sw 含新 JS。未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本、未 Git commit/push。回滚只切换 web；旧 release 与镜像保留。证据：`docs/delivery/2026-11-02-07-cockpit-a-web-release.md`、`docs/verification/2026-11-02-cockpit-a-web-release.md`、`.cache/server-release/training-v1-20261102-211f0df8/`。PWA/iOS 实机仍需用户实际打开确认。


### 2026-11-02 训练日历有氧标记热修

用户反馈 10/22、10/23 有有氧但四态日历未标记。检查发现日历仅读 `session.aerobic`，而历史/趋势主图优先 `trainingType`；旧缓存/导入可能出现 `trainingType=AEROBIC` 但 `aerobic=false`。新增 `sessionMarkerKind`（显式类型优先，旧 `aerobic`/无开始时间休息启发式回退），日历改用本地日期键；有氧汇总、力量容量、部位和六周频率同步使用该分类。新增 calendar 5 项与 frequency 显式类型回归；合成 10/22（力量+有氧）、10/23（有氧）实测四态日历显示 mixed/aerobic 角标。已以 Web-only `training-v1-20261102-d2933702` 发布（上一版 `211f0df8`），备份 `/opt/workout/backups/20261102T025148Z-Rsp1pepk`；线上 JS `index-Aru5oFfv.js` 与本地 dist 哈希一致，server/db 未变。证据：`docs/delivery/2026-11-02-08-calendar-aerobic-hotfix.md`、`docs/verification/2026-11-02-calendar-aerobic-hotfix.md`、`.cache/ui-review/a-cockpit-20261102/calendar-fix/`。


### 2026-11-02 趋势默认与「我的」简化

用户要求趋势默认三月、训练日历与更多分析默认展开；六周柱状图按休息→有氧→力训→both 由浅到深；我的数据区只留导出/导入，账号有网自动上传。`Stats` 默认 `3m`，两个 details 加 `open`；`trainingFrequency` 增加 restDays（只计无训练的显式休息日），频率图新增休息堆叠段并统一“仅力训/力训+有氧”文案，颜色 `#eadcf4→#cda6ee→#d76ac9→#7a1f72`；每周明细加休息列。`Settings` 删除云备份/旧设备/旧数据入口与底部重复 dock，仅保留数据卡导出、导入和“有网自动上传”说明。已以 Web-only `training-v1-20261102-375c7ada` 发布（中间 `40eccd1d` 已被替代），备份 `/opt/workout/backups/20261102T031107Z-fwBmLDao`；JS `index-CNo4556m.js`。证据：`docs/delivery/2026-11-02-09-trend-settings-adjust.md`、`docs/verification/2026-11-02-trend-settings-adjust.md`、`.cache/ui-review/a-cockpit-20261102/trend-settings/`。


### 2026-11-02 训练日历同日有氧角标修复上线

用户反馈四态日历仍有大量有氧记录缺角标。根因：同日“力量+有氧”的格子是 `calendar-mixed`，会渲染 `calendar-mixed-mark`，但该 class 从未在 `src/index.css` 定义样式，元素是 0×0 隐形 span——纯有氧日有角标，同日双类型日只剩力量边框。新增 `calendarMarks(status)` 与 `CALENDAR_MARK_CLASS`：有氧日始终先画左上角有氧三角，同日再补右下角力量三角；`Stats` 按月历角标渲染并补图例，CSS 增加 `calendar-mixed-strength-mark` 与图例色块；`check-calendar-days.mjs` 增加 6 项“角标必须在样式表里可见”的断言。未改分类/统计口径、schema、同步或已有数据。合成账号 390/320、深/浅色实测 10/22（双角标）、10/23 与旧记录（单个有氧角标）、休息日正常，无溢出与报错。已以 Web-only `training-v1-20261102-42bb5205` 发布（上一版 `375c7ada`），备份 `/opt/workout/backups/20261102T034331Z-r6rHBRHL`；线上 JS `index-CglEhBNO.js`/CSS `index-BUN04OOG.css` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。证据：`docs/delivery/2026-11-02-10-calendar-mixed-badge.md`、`.cache/ui-review/a-cockpit-20261102/calendar-mixed/`、`.cache/server-release/training-v1-20261102-42bb5205/`。


### 2026-11-02 趋势周/月/三月翻页

用户要求趋势的 1周/1月能像训练日历一样左右回看历史周期。`trendBitmap.buildTrend` 增加 `offset` 参数（周按自然周、月按自然月、3月按三个月块往回），并返回 `period {label,current}`：当前周期沿用本周/本月/近3月，历史周期显示 `10/26–11/1`、`10月`、`6月–8月`，跨年补年份。`Stats` 增加 `periodOffset` 状态与周期头（‹ 周期 ›，当前周期禁用右箭头，点标签回当前），主数字标签与日期选择器范围跟随周期；翻页后默认选中该周期最近有记录的日子。六周频率、体重、容量、部位仍用原滚动 cutoff，统计口径未变。`check-trend-bitmap` 增加翻页/跨年断言。合成账号 390/320、深/浅色实测 1周→10/26–11/1（3 天）、1月→10月（4 天）、3月→6–8月（7/10）均正常，无溢出与报错。用户批准后已以 Web-only `training-v1-20261102-5fa0da41` 发布（上一版 `42bb5205`），备份 `/opt/workout/backups/20261102T035919Z-1hCokfqc`；线上 JS `index-Bw_Qv0rU.js`/CSS `index-DVGiQKJv.css` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。证据：`docs/delivery/2026-11-02-11-trend-period-paging.md`、`.cache/ui-review/a-cockpit-20261102/trend-period/`、`.cache/server-release/training-v1-20261102-5fa0da41/`。


### 2026-11-02 动作库按使用频次排序

用户要求动作库（全部与按部位）和训练中选动作按过往训练频次排序，最常用的排最前。`exerciseSelection.ts` 新增 `exerciseUsage`（按“出现在一场已完成、非休息训练”计 1 次，同场去重，按 id 与名称双索引兼容旧记录）、`usageOf`、`compareByUsage`、`sortExercisesByUsage`，`selectExercises` 增加可选 usage 参数（不传时仍按名称）。`Exercises` 列表与 `ExercisePicker`（训练添加/替换、模板、补录、历史编辑）共用同一套排序，有历史时显示「常用优先」；模板内动作顺序不变。`check-exercise-selection` 增加频次/去重/未完成排除/旧记录按名命中断言。合成账号 390/320 实测：全部为卧推→深蹲→引体向上，胸部为杠铃卧推→上斜哑铃卧推→哑铃卧推，选择器与动作库顺序一致，无溢出与报错。用户批准后已以 Web-only `training-v1-20261102-b04f7043` 发布（上一版 `5fa0da41`），备份 `/opt/workout/backups/20261102T041359Z-VW2Xudqq`；线上 JS `index-DpQuqFs7.js`/CSS `index-DVGiQKJv.css` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8（部署当下 `/`、`/history`、`/stats` 探测赶上容器重建窗口返回 000，重试后均 200）。证据：`docs/delivery/2026-11-02-12-exercise-usage-order.md`、`.cache/ui-review/a-cockpit-20261102/exercise-usage/`、`.cache/server-release/training-v1-20261102-b04f7043/`。


### 2026-11-02 历史周条翻页与首页有氧入口

用户要求历史顶部七天条能左右翻看历史周；首页要能直接选有氧（跑步/游泳/羽毛球/爬楼梯/爬坡），且做有氧常不开计时、要能存 1 分钟以内的记录。`week.ts` 的 `currentWeek`/`weekTraining` 增加 `weekOffset` 并返回 `label`/`current`；`WeekStrip` 增加可选翻页头（当前周禁用右箭头、点标签回本周），`History` 顶部数字与文案跟随所看周，列表仍不自动按周过滤。`Home` 新增有氧卡片区，点开可选「现在开始计时」或「记录这次有氧」；`AddSession` 支持 `?aerobic=1&name=` 预填有氧表单。有氧短记录本就豁免 `isTooShortToRecord`，本批补 `check-session-gate.mjs` 与端到端验证（0.5 分钟保存为 30 秒），`ActiveWorkout` 账号模式结束页明确提示同步后可在历史改时长。`check-week-summary` 增加翻页断言。合成账号 390/320 实测翻页、有氧入口与短记录入库正常，无溢出与报错。用户批准后已以 Web-only `training-v1-20261102-22214334` 发布（上一版 `b04f7043`），备份 `/opt/workout/backups/20261102T055838Z-VWHg7wHD`；线上 JS `index-cFfSsfSD.js`/CSS `index-BIO2iIOT.css` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。证据：`docs/delivery/2026-11-02-13-history-week-aerobic.md`、`.cache/ui-review/a-cockpit-20261102/history-week-aerobic/`、`.cache/server-release/training-v1-20261102-22214334/`。


### 2026-11-02 iPhone 数字键盘

用户反馈 iPhone 上输重量/次数弹全键盘。原因是 `NumberWheel` 键盘模式用 `type=number` 且在 `useEffect` 里程序聚焦——iOS 只在用户手势内按 `inputmode` 选键盘，提交后再聚焦容易落成字母键盘。改为 `type="text"` + `inputMode`（重量/RPE `decimal`、次数/组间歇 `numeric`）+ `pattern` + `enterKeyHint`，输入即时过滤字母与多余小数点，聚焦改 `useLayoutEffect` 留在同一手势内；历史编辑与补录的数字框补显式 `inputMode`。未改数据字段、校验或保存逻辑。build/lint、19 项契约与合成页面属性/录入验收通过（`type=text`、`inputmode` 正确、`62.5` 与 `10` 正常落库）。用户批准后已以 Web-only `training-v1-20261102-0992efea` 发布（上一版 `22214334`），备份 `/opt/workout/backups/20261102T061208Z-PUajleTK`；线上 JS `index-DpB3X8WI.js` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。iOS 软键盘形态仍需用户实机确认。证据：`docs/delivery/2026-11-02-14-ios-numeric-keyboard.md`、`.cache/ui-review/a-cockpit-20261102/numeric-keyboard/`、`.cache/server-release/training-v1-20261102-0992efea/`。


### 2026-11-02 趋势主图去掉「休息」行

用户要求趋势顶部点阵只保留力训/有氧两行，两行都不亮即视为休息。`BitmapGrid` 去掉休息行与 `is-rest` 样式，`Stats` 文案改成「两行都不亮就是休息（或没有记录）」、图例去掉休息，CSS 删除不再使用的 `.trend-pixel.is-rest.is-on` / `.trend-legend i.is-rest`。`TrendDay.rest`、当天摘要的「休息/未记录」区分、六周频率的休息堆叠段和月历四态都未改。build/lint、19 项契约与合成 390 深/浅色验收通过（行标签为日期/力训/有氧，显式休息日两行不亮），无溢出与报错。用户批准后已以 Web-only `training-v1-20261102-5e410929` 发布（上一版 `0992efea`），备份 `/opt/workout/backups/20261102T062628Z-6vqXZBxY`；线上 JS `index-RwJhilLZ.js`/CSS `index-CUEqQTzB.css` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。证据：`docs/delivery/2026-11-02-15-trend-bitmap-two-rows.md`、`.cache/ui-review/a-cockpit-20261102/bitmap-two-rows/`、`.cache/server-release/training-v1-20261102-5e410929/`。


### 2026-11-02 体重曲线按真实日期间距

用户要求体重趋势图的点距按真实日期而不等距。`Stats` 的体重数据点带本地日期时间戳，X 轴改为 `type="number"` 时间轴（首尾等距 5 个时间刻度、`M/D` 格式、Tooltip 标题同格式），单点时留半天余量；同一天仍只保留一条。顺手修掉该图 Y 轴标签被裁切的老问题（去掉 `unit`、左边距 `-24`→`0`，单位留在 Tooltip 与摘要）。未改数据来源、滚动范围、去重或统计语义。build/lint、19 项契约与合成验收通过：10/01、10/02、10/03、10/20、11/02 五个点像素间隔 `8/8/135.3/103.5`，约 8px/天，与 1/17/13 天成正比；刻度 `10/1…11/2`；深/浅色无溢出与报错。用户批准后已以 Web-only `training-v1-20261102-068d65be` 发布（上一版 `5e410929`），备份 `/opt/workout/backups/20261102T064149Z-2JjAq8iu`；线上 JS `index-DOb8ynwJ.js` 与本地 dist 哈希一致，server/db 容器与镜像未变、仍 V8。证据：`docs/delivery/2026-11-02-16-weight-time-axis.md`、`.cache/ui-review/a-cockpit-20261102/weight-time-axis/`、`.cache/server-release/training-v1-20261102-068d65be/`。
