# 2026-11-22-01 iPhone 优先重设计首阶段

## 已交付

- ActiveWorkout 用纵向动作清单替代训练中横向动作轨道；当前动作展开，其他动作折叠。训练中添加动作默认显示全部部位并沿用使用频率排序，选择器其他场景默认不变。
- `WorkoutLog` 提供组行内重量/次数键盘输入；组号入口提供滚轮、RPE、热身切换和单组删除。单击加组保留原重量/次数继承，批量调整一次应用；缩减时若目标范围包含已完成、热身或已录数据则拒绝批量删除。
- 新增组作短暂淡入/轻微上移；尊重 `prefers-reduced-motion`。使用全站既有休息、保存、确认、训练记录标识和数据仓储，不改 schema 或字段语义。
- 首页把继续训练、模板、有氧移到周汇总和体重之前；手机模板用纵向行、有氧入口收紧为网格。趋势详细分析默认折叠；“我的”增加云备份与教练入口。
- 将旧紫色全局主题改为中性灰绿及松绿操作色，统一页头、按钮、导航、底部操作、弹层、头像、图表状态、深色模式和 PWA 状态栏色。
- ESLint 全局忽略明确排除 `.cache/`，避免旧工程快照被当作项目源码重复检查。

## 验证

- `npm run build`、`npm run lint`：通过。Build 保留既有大 bundle 和 ineffective dynamic import 警告；Browserslist 提示数据库较旧。
- 19 组 `tests/contracts/check-*.mjs`：通过。
- `infra/check-server-package.ps1`：30 项隔离配置检查通过。
- BrowserAcceptanceEnvironment：独立 Testcontainers PostgreSQL，注册了唯一合成账号并成功登录；首页、历史、趋势、设置、模板、云服务在 320、390、1024 px 均无横向溢出。退出并回收本次进程/容器。真实 iPhone 验收按用户要求跳过。
- 发布：`training-v1-20261122-d8ff76df`，前置活动版本 `training-v1-20261104-6f980111`。公网 `/`、`/history`、`/stats`、`/settings`、`/templates`、`/cloud` 均 200；JS/CSS 哈希与本机候选 dist 一致。活动标记指向新版本，Web healthy。server/db 容器 ID 未变且均 healthy。数据库行计数快照 `158/666/2006/43`，schema V8。
- 发布前逻辑备份：`/opt/workout/backups/20261121T162833Z-C4p5WziY`。旧版本及镜像保留。本次没有更新 server、db、Flyway 或模型配置。

## 未完成 / 下一步

- 本次上线属于全站重设计的首阶段，不代表原始目标完成。继续按 [总方案](../ios-workout-redesign.md) 完成历史/详情/补录、模板及动作库、趋势其余分析、设置、云备份/教练全路径的视觉与交互重设计。
- 每批保留全部现有路由、功能、同步和数据语义；覆盖访客/账号、空态/失败、深浅主题及关键浏览器路径。用户同意跳过 iPhone 临时测试入口，因此如无后续要求，不启动临时公网入口。
- 每批完成构建、lint、受影响契约和隔离浏览器验收后，按用户授权的纯 Web 流程发布；备份、保留旧镜像、确认 server/db 容器 ID 不变。
