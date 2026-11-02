# A「训练驾驶舱」前端重写实施计划

日期：2026-11-02
状态：**待确认，未改正式页面**。本文只提交理解、映射、React Bits 审阅、分批与冲突；`src/` 尚未改动。
依据：项目 `AGENTS.md`、`CLAUDE.md`、交接目录 `workout-a-handoff.md`（2026-11-02 修订优先）、`workout-a-prototype.html` 实际浏览器操作、两张 reference 图、当前未提交源码与契约测试。

## 1. 结论先行

1. **A 方向会替换当前 v2 表现层，但不动数据层。** 工作区已有一套未提交、且已发布的 B1–B3 重构（顶部模式胶囊、环形首页、时间轴历史，发布版本 `training-v1-20261102-7a58c611`）。A 与它结构冲突，按本次任务应整体替换其页面结构与样式；`src/data/`、`src/sync/`、`src/db/`、`src/api/` 的保存、队列、版本、身份隔离逻辑保持不动。旧文件不删除，B5 再申请清理。
2. **React Bits 五项全部按 B 类落地：参考效果、自己实现，不复制官方源码。** 原因是许可（MIT + Commons Clause，禁止再分发组件本体或移植版，公开仓库有风险）、依赖（motion / gsap / 80.5 MB 图标包）和默认行为（Swipe Row 滑到底直接提交、Animated Content 100px/0.8s + ScrollTrigger）都与本产品冲突。**不申请新增运行时依赖。**
3. **有三个必须先定的冲突**：趋势范围口径、账号详情缺照片/历史体重字段、v2 表现层的处置。另有六项我给出默认执行方案，若不同意再改（见 §10）。
4. 五批实施：B1 壳/令牌/今日 → B2 训练驾驶舱 → B3 紧凑历史 + 点阵趋势 → B4 模板/动作库/我的 → B5 全链路与性能验收。每批独立快照、独立构建、独立截图证据，不做一次性大爆炸。
5. 验收不能只靠桌面窄屏：B2–B5 使用项目已有的 `BrowserAcceptanceEnvironment`（独立 Testcontainers PostgreSQL、合成账号、当前 `dist`）做真实交互；iOS 实机没测就明确写“未测”。生产发布不在本批授权内。

## 2. 当前基线（必须先说清）

| 项 | 现状 | 对本次的影响 |
|---|---|---|
| 已发布前端 | 交接记录为 `training-v1-20261102-7a58c611`（B1–B3）；本次未访问线上核对 | A 上线需单独授权；本批只改本地源码 |
| 工作区 | 61 个已修改文件 + 大量未跟踪文件，含 v2 表现层与数据/同步演进 | 不 `reset`、不覆盖；已做 96 文件 SHA-256 快照 |
| 路由 | `/`、`/history`、`/stats`、`/settings`、`/exercises`、`/templates`、`/template/:id`、`/pre-workout`、`/session/:id`、`/session-detail/:id`、`/add-session`、`/cloud` | A 不删路由；训练详情目前指向账号详情编辑器 |
| 数据入口 | `useWorkspace` 只读账号缓存；未登录时训练/体重不可用；本机旧库仅保留导出 | A 不改这个产品边界；是否恢复本机模式另行确认 |
| 统计 | `Stats` 范围是**滚动** `now-7天 / now-1个月 / now-3个月`；六周频率是自然周；月历按月独立 | A 点阵要自然周/自然月，存在口径冲突 |
| 详情字段 | 账号 DTO 有 `diet`、`notes`、`distanceKm`，**没有 photos、没有 session.weight**；本机 `pages/SessionDetail.tsx` 仍在源码但已无路由 | “照片放详情”无法直接满足，须定方案 |
| 构建基线 | `npm run build` 通过：JS 938.88 kB / gzip 286.42 kB；CSS 91.24 kB / gzip 16.76 kB | 后续以此对比，不引入新依赖 |
| 回归基线 | `npm run lint` 通过；`tests/contracts/` 16 个检查脚本 | 每批至少跑受影响项 |
| 回滚点 | `.cache/ui-review/a-cockpit-20261102/source-before/`（96 文件，`SHA256SUMS.txt`） | 不删除、不改名；回滚用逐文件恢复，不 `reset --hard` |

原型实测：用 Chrome headless + CDP 在 390/320、深/浅色下真实点击了体重保存、完成组、休息、历史右滑、范围切换、Escape 关层；无控制台异常、无横向溢出。证据在 `.cache/ui-review/a-cockpit-20261102/round1/`。原型仍是合成数据，**不能作为统计或保存成功的证据**。

## 3. 对已确认设计的理解

### 3.1 结构

- 四个底部主入口固定为 **今日 / 历史 / 趋势 / 我的**；模板、动作库、补录、云备份与教练是次级页。
- 每页只有**一个拇指区主操作**：今日继续/开始，训练完成本组/结束休息/结束训练，历史补录，趋势记录体重；模板页开始，动作库新增，我的登录/导出。
- 不沿用 v2 的顶部模式胶囊、环形主视觉、手风琴组表、时间轴历史、四等分数字块。去掉颜色后，新旧两版的信息顺序必须不同。
- 训练页是“当前组驾驶舱”，不是统计页：顶部一行只放天数/组进度/计时三个紧凑读数；主视觉给重量与次数输入；不放大数字挤占输入。

### 3.2 视觉

| 令牌 | 深色 | 浅色 |
|---|---|---|
| canvas | `#120F17` | `#FAF7FC` |
| surface | `#1F1A27` | `#EEE7F2` |
| text | `#FAF7FC` | `#211827` |
| muted | `#C5BACD` | `#62536D` |
| accent（力量/主操作） | `#FF9FFC` | `#81237D` |
| secondary（有氧/次系列） | `#A963FE` | `#6831A5` |

- 大号数字用 800 字重、紧字距、等宽数字；中文正文 16px；辅助 12–13px；训练输入 36px 级。
- 细线圆头图标，统一 `AppIcon`；不新引图标库。
- 边线由正文色透明度派生；浅色强调色压深，不沿用浅粉文字。
- 动效预算：按钮 80–120ms；局部状态 120–160ms；弹层 160–200ms、位移 ≤8px + 透明度；不做循环背景、逐字入场、滚动模糊、整页 3D；reduced-motion 全部降级。

### 3.3 数据视觉优先级

训练天数/次数 → 训练时长 → 有效组/动作数 → 容量。容量只在详情次要位置；首页与趋势不做容量大数字、不做进度环。每日体重是独立主数据，今日与趋势都必须可见。训练中天数在顶栏保留，但不与输入争空间。

## 4. 新页面线框（确认结构用）

```
今日
┌ 11月2日 周日            [同步状态] ┐
│ 3 天  本周训练       3 次 · 2h46m  │
│ 一 二 三 四 五 六 日  (周条)        │
│ 进行中 · 胸部推力日   32:18 1/3组   │
│ 今日体重  72.4 kg           [记录]  │
│ 我的模板  [卡][卡][卡] → 全部模板   │
│ [更多]  [ 继续训练 ]                 │
└─────────────────────────────────────┘
   今日   历史   趋势   我的
```
“更多”在拇指区弹出：自由训练 / 补录 / 动作库 / 管理模板；320 宽不再把四个次级入口挤到首屏外。

```
训练（无底部 tab，返回 + 主操作）
┌ ‹  胸部·推力日                   ⋯ ┐
│ 3天   1/3组   32:18                 │
│ 杠铃卧推   上次 80kg×8 · RPE 8     │
│ ┌ 60 kg ┐ ┌ 8 次 ┐                 │
│ RPE 8   [热身]   [备注]             │
│ ①②③④ 组选择（完成勾选/撤销）       │
│ 休息 01:28  −30  +30  跳过          │
│ 动作切换：卧推 / 上斜 / 夹胸  →     │
└ [ 完成本组 ] ──────────────────────┘
```

```
历史
┌ 历史                    [筛选] ┐
│ 3 天  本周   3次 · 2h46m        │
│ 一 二 三 四 五 六 日             │
│ [全部][力量][有氧][休息]         │
│ 11月2日 周日                    │
│ ┌ 胸部·推力日              ⋯ ┐ │
│ │ 58分钟          18:30–19:28 │ │
│ │ 72.4kg · 饮食：中碳          │ │
│ └─────────────────────────────┘ │
│ 右滑再次训练 · 左滑删除（确认）  │
└ [ 补录训练 ] ──────────────────┘
```

```
趋势
┌ 趋势                          ┐
│ [1周][1月][3月]                │
│ 12 天  本月训练                 │
│ 力训 8 天 · 有氧 4 天 · 休息 3 天│
│ 每天练了什么                    │
│      1 5 10 15 20 25 30        │
│ 力训 ■ □ ■ ...                 │
│ 有氧 ...                       │
│ 休息 ...                       │
│ 灰格=休息 · 淡格=未来           │
│ [查看某一天 ▾]                  │
│ 训练日历 · 四态（折叠）         │
│ 最近六周 / 体重 / 更多分析      │
└ [ 记录体重 ] ──────────────────┘
```

## 5. 功能到新页面/组件映射

约定：`→` 表示新落点；“保留”指复用现有仓储/纯函数/校验，不重写业务。

### 5.1 全局壳与导航

| 现有能力 | 新落点 | 复用/注意 |
|---|---|---|
| 四个主路由与深链 | `AppFrame` + 固定底部四入口 | 路由不删；`/session/*` 不显示 tab |
| 训练中离开页面休息仍在 | `OngoingRest` 全局浮层 | 复用 `accountTraining.updateAccountRest`、`rest-push` 去重 |
| 主题切换 | 我的页 + 今日页头图标 | 复用 `ThemeToggle`/localStorage；默认深色 |
| 滚动位置恢复、页面动效 | `AppFrame` | 复用 `motion.ts`；不按路径 key 重挂载整页 |
| 备案信息 | 页脚保留 | 不进入拇指区 |

### 5.2 今日

| 数据/操作 | 新落点 | 来源/约束 |
|---|---|---|
| 日期、星期、同步状态 | 页头左日期 + 右 `StatusMark` | 只读 `pending`/`failed` 队列计数；真实结果才显示“已同步” |
| 本周训练天数、次数、总时长 | `MetricLead` + 周条 | `finished` 且非休息、本地周；日期过 `date.ts` |
| 周条 | `WeekStrip` | 已练/今天/未来三态；今天不是训练状态 |
| 进行中训练摘要 | 独立一行：名称、已用时间、完成/总组 | `workspace.sessions` 未完成；点击继续 |
| 今日体重 | `WeightSheet` 触发行 | `accountWeights`；校验 0–500；同日唯一；未保存关闭确认；删除确认 |
| 模板选择 | 横向 `rail` 卡片：名称、动作数、工作组数 | 排除 `quick-preset-*`；点卡进预览 |
| 开始/继续（唯一主操作） | `ThumbDock` | 有进行中→继续；否则开始面板：自由力量/有氧/休息日；未登录引导登录 |
| 自由训练 | 开始面板 → `/pre-workout`；也可从“更多” | 保留动作/组次/休息编辑 |
| 补录 | “更多” → `/add-session` | 保留力量/有氧 |
| 动作库、模板管理 | “更多” → `/exercises`、`/templates` | 320 下仍可达，不挤占主操作 |
| 原“最近”横滑 | 从今日移除（历史仍可达） | 不删能力；减少首页堆叠 |

### 5.3 训练（驾驶舱）

| 数据/操作 | 新落点 | 来源/约束 |
|---|---|---|
| 计时 | 顶栏等宽数字 | `startTime` + 每秒 tick；后台/刷新不丢 |
| 本周天数 | 顶栏第一格 | 复用进行中页已加载的会话；不新增查询 |
| 完成/总组、动作进度 | 顶栏第二格 + 动作切换条 | `completedSets`/`totalSets`；有效组仍用 `isCountedSet` |
| 当前动作、上次成绩 | 动作标题下 | 最近一次已结束训练的有效组；排除热身；日期前缀“今天/昨天/N天前” |
| 重量/次数 | 两列大数字，点开 `NumberWheel` | 保留键盘/滚轮、小数、0 有效、清空、重量继承与独立来源 |
| RPE | 紧凑选择行 | `clampRpe` 6–10、0.5 步、可空 |
| 热身/正式切换 | 组号旗标 | `toggleWorkoutSetType`；不改变稳定 ID、顺序、完成状态 |
| 完成勾选 | `SetCheck`（Spring Check 效果） | 调用现有 `toggleSet`；热身不触发休息；可撤销；不删文字、不缩放整行 |
| 组选择 | 横向组轨道 | 选中组决定输入；完成态可见；不伪造 44px 小格 |
| 加组 | 组轨道末尾 `＋` | `appendWorkoutSet` 继承最近重量；不弹窗、不自动补写历史 |
| 删组 | 组菜单/按钮 | 有数据先确认；至少保留一组 |
| 休息 | 训练内固定 `RestPanel`；离页紧凑 `rest-dock` | `restEndTime` 持久化；−30/+30/+60；结束休息只由唯一主操作触发；提示音/振动/通知；账号推送同步；离页主操作上移不遮挡 |
| 动作切换 | 横向动作条 + “更多” | 切换不丢输入；一次只编辑一个动作 |
| 拖拽排序 | “更多 → 调整顺序”面板 | Pointer 拖动 + 方向键；复用现有算法与 aria-live |
| 替换动作 | “更多” | 有已录入组先确认；只影响本次训练；模板/动作库不变 |
| 移除动作 | “更多” | 确认；已录入组一起删除；至少保留一个动作 |
| 添加动作 | 固定次级按钮 | `ExercisePicker`；可搜索/按部位/新建动作 |
| 备注 | 折叠区 | 500 字；防抖保存；结束前 flush；失败提示 |
| 结束训练 | 主操作第三态 | 确认层：结束并保存/放弃；不足 1 分钟力量丢弃说明页；有氧豁免 |
| 放弃 | 结束确认层 | 删除本次会话；不写历史 |
| 总结 | 独立总结视图 | 去掉旧品牌头；时长、完成动作、有效组、逐动作组；有氧改时长/距离；返回与查看历史；账号只读规则保留 |
| 保存失败 | 顶部 `StatusMark` + 文案 | `storageError`/队列状态；不假装成功 |
| 屏幕常亮 | 保留 `useWakeLock` | 不新增权限 |

**主操作状态**：休息中→“结束休息”；全部组完成→“结束训练”；其余→“完成本组”。若用户手动选中一个已完成的组，主操作显示“取消完成”（沿用撤销规则），避免点“完成本组”反而把已完成组改回未完成——这是对三态的必要补充，需确认。

### 5.4 历史列表

| 数据/操作 | 新落点 | 来源/约束 |
|---|---|---|
| 本周天数、次数、总时长 | 顶部 `MetricLead` + 周条 | 未筛选会话计算；周条不随筛选跳 |
| 类型筛选 | `Segmented`（Rubber Segment 效果） | 全部/力量/有氧/休息；保持筛选状态 |
| 日期筛选 | “筛选”层：开始/结束日期 | 保留 `from/to` 查询参数；校验 from≤to；清除 |
| 按日分组 | 日标题 + 卡片 | 本地日期；同日力量在有氧前 |
| 卡片三行 | 标题+菜单 / 时长+起止 / 体重+饮食 | 仅这些字段；部位/照片移详情 |
| 完整力量/有氧边框 | 卡片外框 | 力量 accent、有氧 secondary、休息中性 |
| 点标题进详情 | 标题按钮 | 不占整行“查看详情” |
| 再次训练 | 右滑 / 菜单 | `resumeAccountSession` 新建 ID；原记录不变；休息日不可用 |
| 删除 | 左滑 / 菜单 → 确认层 | 账号走 `archiveAccountSession`；本机旧记录走 `db.sessions.delete`；取消无写入 |
| 滑动与滚动 | `SwipeRecord` | 垂直位移优先；阈值 80px；不滑到底直接执行 |
| 空态/加载/未登录/无筛选结果 | `StateNotice` | 分别说明，不混用 |
| 体重 | 当天 `weights` 优先，`session.weight` 兜底 | 没有则“体重未记录” |
| 饮食 | 枚举摘要 | 低碳/中碳/高碳/放纵餐；无则“饮食未记录” |
| 补录（唯一主操作） | `ThumbDock` | `/add-session` |

### 5.5 历史详情

| 数据/操作 | 新落点 | 来源/约束 |
|---|---|---|
| 名称、日期、类型、时长、距离 | 详情头 + 指标 | 账号只读/可编辑按既有版本保护 |
| 动作、组、重量/次数/RPE/热身/完成 | 动作卡 + 组表 | 复用 `reviseAccountSession`、`historyAutosave`、版本/修订校验 |
| 添加/替换动作、加组、删组 | 编辑态 | 新组默认完成；删除先确认；自动保存 700ms |
| 备注、饮食 | 详情字段 | 账号 `diet` 可写；备注 2000 字（账号校验） |
| 体重 | 当天体重只读 | `weights` 表；账号 DTO 无 session.weight |
| 部位 | 从动作定义推导 | 详情展示，不写回 |
| 照片 | **缺口** | 账号 DTO 无 photos；本机旧详情页无路由。见 §10-Q3 |
| 容量 | 次要行 | `sessionVolume`；不做大数字/环 |
| 删除 | 详情底部/菜单 | 确认；账号归档 |
| 再次训练 | 详情主操作 | 新建 ID；原记录不变 |
| 草稿恢复、冲突、同步失败 | 提示 + 重试 | 复用 `historyAutosave`/`Retry`；迟到响应不回填旧身份 |

### 5.6 趋势

| 数据/操作 | 新落点 | 来源/约束 |
|---|---|---|
| 1周/1月/3月 | `Segmented` | 只保留三段；不保留 6月/全部 |
| 训练天数（去重） | `MetricLead` | 同一本地日期只算一天；休息/未完成/未来不计 |
| 日期×训练类型点阵 | `BitmapGrid` | 横轴日期、纵轴**力训 / 有氧 / 休息**；亮格=当天有这类记录；同日力训+有氧两行同亮；**主图不显示部位** |
| 休息行 | 休息记录 | 仅显式 REST 记录点亮（灰格）；未记录全暗；休息不计入训练天数 |
| 3月布局 | 三个月各一张类型点阵纵向排列 | 不压成 90 列，也不把部位塞回纵向 |
| 未来日期 | 淡化、不统计 | 与“未记录”区分 |
| 某一天查看 | 日期选择 | 44px 控件；显示当天力训/有氧/休息与记录；跳历史当日 |
| 图例 | 力训/有氧/休息/未记录/未来 | 不把今天当第五态 |
| 四态月历 | 折叠区 | 力训/有氧/同日/休息；今天下划线；切月、点日期进历史 |
| 六周频率 | 保留现有图 | `trainingFrequency`：本周截至今天，完整周均值排除本周；点周进历史 |
| 体重曲线 | 独立区块 | 不与频率双轴；真实日期间距；测量明细；空态入口 |
| 更多分析 | 折叠区 | 容量（kg·次）、部位次数、有氧汇总；口径不变；**部位只在折叠分析出现，不进主图** |
| 记录体重（唯一主操作） | `WeightSheet` | 与今日共用；保存后两页同步显示 |
| 范围口径 | **冲突** | 见 §10-Q2 |

### 5.7 模板 / 自由训练

| 数据/操作 | 新落点 | 约束 |
|---|---|---|
| 模板列表 | 卡片：名称、动作数、工作组、热身 | 保留 `normalizeTemplate` |
| 预览/编辑/开始/删除 | 卡片与详情 | 编辑自动保存串行队列；删除确认 |
| 批量改组数 | 详情/列表的“批量” | 现有“全部设为 1 个工作组”语义保留 |
| 动作增删、组数、次数、热身、休息 | 详情编辑 | `stepItemCount`、`MAX_WARMUP_SETS`、`clampRestSeconds` |
| 拖拽/方向键排序 | 详情 | 复用 Pointer + 键盘，不删 aria-live |
| 模板开始 | 详情主操作 | 先等保存队列；已有进行中训练则恢复，不新建 |
| 自由训练 | `/pre-workout` | 保留动作/组次/休息；开始主操作 |
| 合并手臂模板 | 列表条件入口 | 保留，不自动执行；失败不覆盖 |
| 新建模板 | 列表主操作 | 名称弹层 |

### 5.8 动作库 / 我的 / 补录 / 服务页

| 数据/操作 | 新落点 | 约束 |
|---|---|---|
| 动作分类、搜索 | 动作库页 | 动态部位含自定义；排序/过滤复用 |
| 新增/编辑名称、部位、休息 | 动作编辑层 | 账号必填；校验 1–100 字、部位 1–32 字、休息 30–600 |
| 归档/删除 | 动作编辑层 | 服务端拒绝被引用；历史保留；确认 |
| 账号、登录、退出 | 我的页 | `AccountControls`；注册入口仍在云页 |
| 同步状态、重试、冲突 | 我的页状态行 | 真实队列/会话状态；不伪造 |
| 导出 | 我的页 | 版本 3 JSON；账号数据/旧设备数据分开 |
| 导入 | 我的页 | 选择备份→预览→确认→结果；仅完成训练；模板/体重/照片不导入 |
| 推送开关 | 我的页 | 支持性/主屏幕/配置状态；开启/关闭/测试；真实结果 |
| 模板/动作库入口 | 我的页 | 保留 |
| 云备份、教练 | 我的页“更多” | 保留路由与业务；仅换外壳/令牌（见 Q6） |
| 补录力量/有氧 | `/add-session` | 日期、名称、时长、距离、组；校验与短训练规则保留 |
| 休息日 | 今日开始面板 | 记录今日休息；不参与训练天数 |

## 6. 组件清单与复用

| 组件 | 职责 | 复用页面 | 类型 |
|---|---|---|---|
| `AppFrame` | 安全区、滚动、底部导航、内容宽度 | 今日/历史/趋势/我的/模板/动作库 | 新建 |
| `ThumbDock` | 唯一主操作 + 次级操作 + loading/disabled | 今日/训练/历史/趋势/模板 | 新建 |
| `PageHead` | 日期/标题/同步状态 | 四个主页面 | 新建 |
| `WeekStrip` | 七天训练/今天/未来 | 今日/历史 | 新建 |
| `MetricLead` | 大数字+单位+口径 | 今日/历史/趋势 | 新建 |
| `Segmented` | 选中底片滑动、轻微弹性 | 趋势范围/历史类型 | 新建（Rubber 效果） |
| `SetCheck` | 组完成勾选/撤销 | 训练（唯一业务位置） | 新建（Spring 效果；例外说明见 §7） |
| `SwipeRecord` | 双向滑动 + 菜单替代 | 历史 | 新建（Swipe 效果） |
| `StatusMark` | 已保存/待同步/已同步/失败 | 今日/训练/历史/我的 | 新建 |
| `BitmapGrid` | 日期×力训/有氧/休息点阵 | 趋势 | 新建 |
| `WeightSheet` | 体重录入/修改/删除 | 今日/趋势 | 新建（替代 `DailyWeight` 内联表单） |
| `SheetFrame` | 弹层标题/内容/焦点/关闭 | 体重/模板/动作/导入/确认 | 新建（包 `MotionDialog`） |
| `RestPanel` | 训练内休息倒计时与调整；离页紧凑休息条 | 训练/全局 | 训练内新建；`OngoingRest` 改写 |
| `ExerciseRail` | 当前动作切换与进度 | 训练 | 新建 |
| `FormField` 等 | 紧凑表单 | 模板/动作库/补录/我的 | 复用 `FormControls` |
| `NumberWheel` | 重量/次数/RPE 输入 | 训练 | 复用，不改语义 |
| `ExercisePicker` | 动作选择/新建 | 训练/模板/补录/详情 | 复用 |
| `ConfirmDialog` | 删除/结束/替换确认 | 全站 | 复用 |
| `MotionDialog/MotionInline` | 弹层 presence/滚动锁 | 全站 | 复用；只加 8px/180ms 变体 |

## 7. React Bits 审阅结论

### 7.1 事实基线（抓取时点 2026-11-02）

- 仓库：`DavidHDev/react-bits`，`main` 提交 `4dc7b5b7772e1217c8fb8d2a7aa074302180e5b4`（2026-10-31T00:02:37Z）。仓库根 `package.json` 为 `private: true`、`version: 0.0.0`；GitHub **tags 0、releases 0**，只能用 commit SHA 标识。
- 官网安装方式是把源码拉进项目（shadcn registry，`@react-bits/<Name>-TS-*`）。**可落地源码在 `src/ts-default/…` / `src/ts-tailwind/…`**；`src/content/…` 是官网演示页，不应作为采用依据。下文体积按 `ts-default` 源码计。
- 许可：根目录 **`LICENSE.md`**（不是 `LICENSE`），标题 **“MIT + Commons Clause License Condition v1.0”**，Copyright (c) 2026 David Haz。GitHub API 的 `license` 字段为 `other / NOASSERTION`，再次确认不是纯 MIT。关键限制原文：*“You may use this Software, including for any commercial purpose, so long as you do not sell, sublicense, or redistribute the components themselves—whether alone, in a bundle, or as a ported version.”* 保留版权与许可声明后“作为应用的一部分”使用通常可行，但把组件源码放进公开仓库是否构成再分发需要法务判断；本计划不把它当默认路径。
- 依赖（以官网 registry 声明为准）：Rubber Segment `motion@^12.23.12`；Spring Check `motion` + `@hugeicons/core-free-icons@^4.3.3`（只取一个对勾 path）；Swipe Row `motion` + `@hugeicons/react@^1.1.10` + `@hugeicons/core-free-icons@^4.3.3`；Status Mark `motion`；Animated Content 只有 `gsap@^3.13.0`（**没有** `@gsap/react`）。
- 依赖体积（npm registry `dist.unpackedSize`，**不是 gzip**）：`motion 12.23.21 / 386,188 B`（当前 latest 14.9.0 / 938,523 B，上游未验证 14）；`gsap 3.13.0 / 6,113,586 B`（latest 3.15.0 / 6,258,071 B）；`@hugeicons/core-free-icons 4.3.3 / 72,625,844 B / 12,073 文件`；`@hugeicons/react 1.1.10 / 35,899 B`。未安装依赖，无法隔离构建，故**不提供 gzip 数字**。
- 本产品已有动画体系：`src/lib/motion.ts`（Web Animations）+ CSS，零依赖；再引 motion/gsap 会形成第二套体系。

### 7.2 五项逐项结论

| 组件 | 可落地源码（提交内） | 源码体积 | 实际依赖 | 官方默认与冲突 | 结论 |
|---|---|---|---|---|---|
| [Rubber Segment](https://reactbits.dev/micro/rubber-segment) | `src/ts-default/Micro/RubberSegment/RubberSegment.tsx` + `.css` | 13,117 + 2,545 B | motion/react | 300ms spring、stretch 100%、squash 3、可拖拽；默认高度 sm/md 仅 28/36px | **B**：CSS transform 底片 + 160ms 轻回弹；不拖拽、不拉伸文字、不挤相邻控件；键盘 radiogroup 自实现 |
| [Spring Check](https://reactbits.dev/micro/spring-check) | `src/ts-default/Micro/SpringCheck/SpringCheck.tsx` + `.css` | 6,366 + 2,580 B | motion/react + Hugeicons（仅 `Tick02Icon` 的 path） | 200ms、整行 checkbox + 默认 `strike='left'` 删除线 + box swell；完成项透明度 0.42 | **B**：SVG 勾线 + 填充 140ms；`strike=none`、不缩放整行、不降低可读性；内联勾线 path，不引 Hugeicons |
| [Swipe Row](https://reactbits.dev/micro/swipe-row) | `src/ts-default/Micro/SwipeRow/SwipeRow.tsx` + `.css` | 15,241 + 4,248 B | motion/react + Hugeicons（删除图标） | 单向；`fullSwipe=true`、`commitAt=0.6` 滑到底直接提交；`Delete/Backspace` 直接提交 | **B**：双向、80px 阈值、只露操作不提交；删除仍走确认；复用现有 `historySwipe` 垂直优先判断 |
| [Status Mark](https://reactbits.dev/micro/status-mark) | `src/ts-default/Micro/StatusMark/StatusMark.tsx` + `.css` | 5,927 + 3,912 B | motion/react | 300ms、pending/running/done/failed/cancelled、带文字删除线；**纯展示、不可交互** | **B**：160ms 图标过渡；四态“本机已保存/待同步/已同步/失败”；状态来自真实业务，不按动画结束假装成功 |
| [Animated Content](https://reactbits.dev/animations/animated-content) | `src/ts-default/Animations/AnimatedContent/AnimatedContent.tsx`（无 CSS） | 7,081 B | gsap + ScrollTrigger，模块顶层 `registerPlugin` | 默认 100px、0.8s、scroll 触发、stagger/blur/tilt/wipe；运行中切换 reduced-motion 不响应 | **B**：8px + 180ms 透明度；只用于弹层局部内容；无 ScrollTrigger、无逐项延迟、无全页包装 |

**分类汇总：A=0，B=5，C=0（五项均不复制源码）。**
**依赖申请：本批 0 项。** 即使 Rubber/Status 技术上可直接采用，也必须先批准 `motion` 运行时依赖并处理 Commons Clause；B 类已能复现本产品需要的效果，不申请。若你要求 A 类，需要单列“依赖 + 许可 + 体积实测”审批，并补第三方声明文件。

### 7.3 四个板块的主动扫描（新增候选）

逐项核查后，**本轮新增采用 0 项**；以下为明确排除，避免“为了用 React Bits 加特效”。链接为官网 kebab-case 入口，采用前会再次核对 200。

| 候选（官方链接） | 板块 | 设想落点 | 分类与理由 |
|---|---|---|---|
| [Count Up](https://reactbits.dev/text-animations/count-up) | Text Animations | 趋势/历史数字 | C：交接明确禁止用于训练数字、计时；统计数字跳动会误导 |
| [Blur Text](https://reactbits.dev/text-animations/blur-text) / [Split Text](https://reactbits.dev/text-animations/split-text) | Text Animations | 页标题/空态 | C：交接明确排除；逐字/模糊入场制造等待 |
| [Rotating Text](https://reactbits.dev/text-animations/rotating-text) / [Text Loop](https://reactbits.dev/text-animations/text-loop) | Text Animations | 今日提示 | C：无业务信息，持续动效干扰单手操作 |
| [Scroll Reveal](https://reactbits.dev/text-animations/scroll-reveal) | Text Animations | 长列表 | C：滚动触发与列表滚动冲突；历史/趋势不需要入场 |
| [Pixel Transition](https://reactbits.dev/animations/pixel-transition) | Animations | 模板预览切换 | C：遮挡内容、延迟可读性；模板预览应即时 |
| [Fade Content](https://reactbits.dev/animations/fade-content) | Animations | 弹层 | C：已有 `MotionInline`/8px+180ms 方案，避免两套；官方版还依赖 gsap+ScrollTrigger |
| [Click Spark](https://reactbits.dev/animations/click-spark) / [Star Border](https://reactbits.dev/animations/star-border) | Animations | 完成组/主按钮 | C：与 Spring Check/主操作竞争；装饰性火花或光带不改善反馈 |
| [Warp Text](https://reactbits.dev/text-animations/warp-text) / [Glare Hover](https://reactbits.dev/animations/glare-hover) / [Magnet](https://reactbits.dev/animations/magnet) | Animations | 卡片/按钮 | C：鼠标悬停为主，手机无意义 |
| [Aurora](https://reactbits.dev/backgrounds/aurora) / [Silk](https://reactbits.dev/backgrounds/silk) / [Particles](https://reactbits.dev/backgrounds/particles) / [Dot Grid](https://reactbits.dev/backgrounds/dot-grid) | Backgrounds | 今日/趋势背景 | C：交接明确排除持续动态背景；点阵是数据图，不能用装饰点阵冒充 |
| [Squish Switch](https://reactbits.dev/micro/squish-switch) | Micro | 热身/正式开关 | C：现有“组号旗标”是紧凑且已确认的切换；再加开关会重复状态、增大行高；默认还带 hover 放大 |
| [Glide Select](https://reactbits.dev/micro/glide-select) | Micro | RPE 选择 | C：触摸拖动与页面纵向滚动冲突；RPE 用离散按钮更稳 |
| [Jelly Radio](https://reactbits.dev/micro/jelly-radio) | Micro | 部位/RPE chips | C：用户明确排除“挤动相邻控件”；Rubber Segment 已覆盖选中反馈 |
| [Scrub Field](https://reactbits.dev/micro/scrub-field) | Micro | 重量/次数输入 | C：用户明确排除：横向拖动与页面滚动冲突，不能替代常规数字输入 |
| [Hold Button](https://reactbits.dev/micro/hold-button) | Micro | 结束/删除确认 | C：用户明确排除：不擅自替换原有确认操作 |
| [Swipe Toast](https://reactbits.dev/micro/swipe-toast) | Micro | 保存/同步提示 | C：已有 StatusMark + 页面内状态；toast 会遮挡底部主操作，且依赖 Hugeicons |
| [Slide Commit](https://reactbits.dev/micro/slide-commit) | Micro | 结束训练/删除确认 | C：会替换既有确认与“放弃”分支；确认流程必须显式，不做滑动提交 |
| [Lattice Loader](https://reactbits.dev/micro/lattice-loader) | Micro | 首屏加载 | C：仅首次读取需要轻提示；持续 loader 制造等待感；官方版也缺 reduced-motion |

### 7.4 五项效果的具体实现约定

- **Rubber Segment**：三等分轨道，底片绝对定位，`transform: translateX()`；160ms `cubic-bezier(.34,1.3,.64,1)`；不改变轨道宽度/字号/相邻控件位置；`role=radiogroup`，左右方向键 + Home/End；reduced-motion 直接跳转。
- **Spring Check**：SVG `stroke-dashoffset` 勾线 + 填充缩放，140ms；不改变行高、不遮挡重量/次数；`aria-pressed`；reduced-motion 即时；卸载/页面隐藏停止；不改完成/撤销业务。
- **Swipe Row**：Pointer Events，`touch-action: pan-y`；|dy|>|dx| 且 >8px 时放弃横滑；阈值 80px；露出 80px 操作区；滑到底也不执行；菜单提供同等入口；键盘 ArrowLeft/Right/Escape；删除确认；右滑新建训练。
- **Status Mark**：四态图标：点（本机已保存）/ 虚线圈（待同步）/ 旋转弧（仅真实请求中）/ 勾或叉（已同步/失败）；160ms；文字始终与图标同时出现；reduced-motion 不旋转；隐藏标签页停止循环。
- **Animated Content**：仅弹层内容块（体重表单、模板预览动作列表、动作选择结果）；进入 8px + 180ms opacity；不做退出长动画、不做 stagger/blur/tilt；不套整页。

## 8. 分批实施

每批开始前把受影响文件复制到 `.cache/ui-review/a-cockpit-20261102/source-before-bN/`，并生成 `SHA256SUMS.txt`；批末再复制一份 `source-after-bN/`。回滚只做逐文件恢复，不 `git reset`、不删用户文件。

### B1 基础壳 / 令牌 / 今日

**改动**
- `src/index.css`：替换 A 令牌；新增 `.cockpit-*` 布局与 `AppFrame/ThumbDock/WeekStrip/MetricLead/Segmented/StatusMark` 样式；旧类暂留（未迁移页仍可用），B5 再清理。
- `index.html`：浅色 `theme-color` 改 `#FAF7FC`；其余不动。
- `src/App.tsx`：统一 `AppFrame`；四 tab 固定；训练页不显示 tab；保留路由、滚动恢复、页面动效、`OngoingRest`。
- `src/components/BottomNav.tsx`：顺序改为 今日/历史/趋势/我的；A 的选中态与安全区。
- 新建 `AppFrame.tsx`、`ThumbDock.tsx`、`PageHead.tsx`、`WeekStrip.tsx`、`MetricLead.tsx`、`Segmented.tsx`、`StatusMark.tsx`、`SheetFrame.tsx`、`WeightSheet.tsx`。
- `src/pages/Home.tsx`：按 §5.2 重写；`DailyWeight` 改为 `WeightSheet` 触发器。
- `src/components/DailyWeight.tsx`：保留校验/保存/删除逻辑，外壳迁到 `WeightSheet`。

**验收**
- `npm run build`、`npm run lint`；16 个契约脚本中至少 `check-calendar-days`、`check-workspace-sharing`、`check-history-presentation` 通过。
- 320/390 × 深/浅截图：今日（有/无进行中训练、无模板、无体重、未登录、离线提示）；长模板名；软键盘打开体重表单；安全区。
- 实测：记体重→今日与趋势同值；开始训练→继续；模板预览；补录/动作库可达。
- 对比度脚本：正文、辅助、主按钮 ≥4.5:1。

**回滚**：恢复 `source-before-b1/`；数据无写入（除合成验收账号）。

### B2 训练驾驶舱

**改动**
- `src/pages/ActiveWorkout.tsx`：保留全部状态/保存/计时/休息/推送/排序逻辑，重写 JSX 与交互壳；新增顶栏、动作条、组轨道、大输入、休息条、更多面板、总结视图。
- `src/components/CheckButton.tsx` → `SetCheck`（保留旧文件直到 B5）；`OngoingRest.tsx` 换 `RestPanel` 外壳。
- 新建 `ExerciseRail.tsx`、`RestPanel.tsx`；扩展 `SheetFrame`。
- `src/lib/motion.ts`：增加 8px/180ms 局部变体（不改现有 5px/190ms 默认）。

**验收**
- `npm run build`、`npm run lint`；`check-workout-entry`、`check-training-sync`、`check-motion`、`check-history-autosave`。
- 合成账号全路径：模板开始→完成第 1 组→休息→结束休息→自动到第 2 组→改重量/次数/RPE→切热身→加组/删组→替换/移除/拖拽排序→备注→结束保存→总结→历史可见。
- 异常：离开训练页休息浮层仍在；刷新恢复计时/休息；保存失败提示；多标签编辑锁；不足 1 分钟丢弃；放弃训练。
- 320/390 深/浅截图；软键盘不遮当前组；reduced-motion 全路径。

**回滚**：恢复 `source-before-b2/`；数据/队列未改。

### B3 紧凑历史 + 点阵趋势

**改动**
- `src/pages/History.tsx`、`src/components/HistoryCard.tsx`：按 §5.4 重写；新建 `SwipeRecord.tsx`；复用 `historySwipe.ts`。
- `src/pages/Stats.tsx`：按 §5.6 重写；新建 `BitmapGrid.tsx`、`lib/trendBitmap.ts`、`lib/historySummary.ts`（或扩展现有纯函数）。
- 新增 `tests/contracts/check-trend-bitmap.mjs`、`check-history-summary.mjs`。

**验收**
- `npm run build`、`npm run lint`；`check-history-presentation`、`check-calendar-days`、`check-training-frequency`、新点阵/摘要契约。
- 合成数据：1周/1月/3月天数去重；同日多部位同亮；未来日期淡化不计；自定义部位/未知部位行；3月三张月图；点日期看当天；四态月历折叠；六周频率均值排除本周；体重曲线独立；容量只在更多分析。
- 历史：320 长标题/长文案不撑破；三行字段正确；左右滑与纵向滚动互不干扰；删除必须确认、取消无写入；再次训练新 ID、原记录不变；筛选无结果/空态/未登录。
- 320/390 深/浅截图。

**回滚**：恢复 `source-before-b3/`；统计函数不改，只新增展示纯函数。

### B4 模板 / 动作库 / 我的 / 补录

**改动**
- `Templates.tsx`、`TemplateDetail.tsx`、`PreWorkout.tsx`、`Exercises.tsx`、`Settings.tsx`、`AddSession.tsx`、`AccountControls.tsx`、`RestPushControls.tsx`、`TrainingImportPanel.tsx`。
- `Cloud.tsx`、`CoachPanel.tsx`：仅统一外壳/令牌，不重排业务（待 Q6）。
- `AccountSessionDetail.tsx` / `SessionDetail.tsx`：详情字段与照片方案按 Q3。

**验收**
- `npm run build`、`npm run lint`；`check-template-workout`、`check-account-resources`、`check-exercise-selection`、`check-rest-push`、`check-cloud-session`、`check-agent-plan`。
- 合成账号：新建模板→加动作→改组次/热身/休息→拖动排序→开始→删除确认→批量改组数；动作新增/编辑/归档（被引用时拒绝）；登录/退出/导出/导入预览/推送开关/离线/过期/冲突；补录力量与有氧。
- 320/390 深/浅截图；空态；导入错误；推送不支持。

**回滚**：恢复 `source-before-b4/`。

### B5 全链路、性能与清理

- 全页面 320/390 × 深浅截图；长内容、空态、离线、保存失败、重试、同步冲突、身份切换；软键盘、安全区、reduced-motion；滑动/滚动冲突。
- 低性能场景：CDP CPU 4×/6× throttle，记录长任务与交互耗时；不编造“提升百分比”。
- 清理旧样式/未引用组件（**删除文件需单独批准**）；更新 `docs/frontend-feature-parity.md`、交付记录与验证记录。
- 类型检查、lint、16 契约 + 新增契约；受影响回归；`git diff` 审阅。
- iOS 实机：若无设备，明确写“未测”；不以桌面窄屏替代。

## 9. 验证命令与环境

```powershell
cd D:\CCDevelop\workout-master
npm run build
npm run lint
node tests/contracts/check-training.mjs
node tests/contracts/check-workout-entry.mjs
node tests/contracts/check-training-sync.mjs
node tests/contracts/check-training-frequency.mjs
node tests/contracts/check-calendar-days.mjs
node tests/contracts/check-history-presentation.mjs
node tests/contracts/check-history-autosave.mjs
node tests/contracts/check-motion.mjs
node tests/contracts/check-template-workout.mjs
node tests/contracts/check-account-resources.mjs
node tests/contracts/check-exercise-selection.mjs
node tests/contracts/check-rest-push.mjs
node tests/contracts/check-cloud-session.mjs
node tests/contracts/check-agent-plan.mjs
node tests/contracts/check-workspace-sharing.mjs
node tests/contracts/check-workout-presets.mjs
# B3 新增
node tests/contracts/check-trend-bitmap.mjs
node tests/contracts/check-history-summary.mjs
```

浏览器真实交互（合成账号，独立库）：

```powershell
cd D:\CCDevelop\workout-master\server
.\mvnw.cmd -q test-compile dependency:build-classpath "-Dmdep.outputFile=target/test-classpath.txt"
$cp = 'target/test-classes;target/classes;' + (Get-Content target/test-classpath.txt -Raw).Trim()
& "$env:JAVA_HOME\bin\java.exe" -Xmx256m -cp $cp io.github.cgz4526.workout.assistant.BrowserAcceptanceEnvironment --training-v1
# 输出 ACCEPTANCE_READY 后读取 .cache/browser-acceptance/isolated-*/ready.json 的入口
```

- 该环境使用自身 Testcontainers PostgreSQL、唯一 Cookie、模拟模型；不连接现有 8088 / 生产库。
- 浏览器操作使用本机 Chrome headless + CDP（已用于原型），保存真实截图与 JSON 结果到 `.cache/ui-review/a-cockpit-20261102/`。
- 若 Docker/Testcontainers 启动失败：只报告“静态/纯函数检查通过，真实交互未验收”，不伪称通过。
- 不读取真实备份、浏览器 profile、密钥或模型上下文作为夹具。

## 10. 需要确认的冲突与依赖申请

### 必须先定（阻塞）

**Q1. 现有 v2 表现层如何处置？**
交接记录显示已发布 `training-v1-20261102-7a58c611`（B1–B3：模式胶囊、环形、时间轴），本次未访问线上复核。A 会替换这些页面。建议：替换表现层与样式，保留 `ModeRail.tsx` 等旧文件不引用，B5 再申请删除；数据/同步/队列不动。请确认“A 覆盖 v2 表现层”是本次任务的范围。

**Q2. 趋势范围口径（统计冲突）**
现状：`Stats` 的 1周/1月/3月是**滚动**范围（`now-7天 / now-1个月 / now-3个月`），并驱动体重、容量、部位分析。
A 要求：1周=自然周、1月=自然月、3月=当前月+前两月。
建议（低风险）：**点阵与训练天数用自然周期**；体重/容量/部位继续用既有滚动范围，并在“更多分析/体重”处标注“沿用既有滚动口径”。这样不改变现有统计数字。
备选：整页统一自然周期——会改变体重/容量/部位的显示结果，属于统计口径变更，需要你明确批准。
请选择 1 或 2。

**B3 实施备注（2026-11-02）**：按建议 1 落地——主图/训练天数用自然周期，体重/容量/部位仍用既有滚动 cutoff，并在体重区标注差异；未改统计口径。若后续要求整页统一自然周期，需单独批准统计口径变更。

**Q3. 历史详情的照片与历史体重**
账号训练 DTO 只有 `diet/notes/distanceKm`，**没有 photos，也没有 session.weight**；本机 `SessionDetail`（含照片/饮食/体重）已无路由。A 要求“照片等放详情，不能删除字段或功能”。
建议（不改 schema）：
1. 详情展示饮食、备注、当天体重（weights 表）、部位、容量；照片仅对“本机旧数据”保留一个明确入口（恢复旧详情页，不动账号 DTO）。
2. 账号详情明确标注“照片仅保留在本机旧记录”，不假装已支持。
3. 若要账号照片/训练内体重，需新增后端字段与迁移，另批批准。
请选择 1/2/3。

### 默认执行（不同意再改）

**Q4. 训练主操作第四态。** 选中已完成组时显示“取消完成”（撤销），其余三态按需求；完成后自动进入下一个未完成组，休息结束时再切换。是否接受？

**Q5. 训练页导航。** 训练页隐藏底部四 tab，只保留返回 + 主操作 + 休息条，避免误触；离开训练后全局休息浮层仍在。是否接受？

**Q6. 云备份/教练。** A 文档未列，但 `/cloud` 与 CoachPanel 是完整功能。建议保留路由与业务，只统一外壳/令牌，入口放“我的 → 更多”，不重排其信息结构。是否接受？

**B4 实施备注（2026-11-02）**：按建议保留 `/cloud` 与 CoachPanel 的路由与业务，仅在“我的”加“云备份与教练”入口；本批未重排其内部信息结构。

**Q7. Geist 字体。** 本轮不新增字体文件，用系统字体 + 紧字距/等宽数字达到 Geist 气质；若要精确 Geist，需要本地托管 OFL 子集并测量体积，另申请。是否接受？

**Q8. 未登录/本机模式。** 现状是账号必需（未登录不能开始训练/记体重，旧本机库只导出）。A 不改这个边界。是否保持？若要恢复本机可用，属于数据层/产品边界变更，需另批。

**Q9. 验收环境。** 是否允许启动 `BrowserAcceptanceEnvironment`（独立 Testcontainers PostgreSQL、合成账号、当前 dist）做真实浏览器交互？它不接触现有数据/生产；Docker 已可用。

### 依赖申请

**本轮 0 项。** 不新增 motion/gsap/Hugeicons，不复制 React Bits 源码。若你要求 A 类（官方源码适配），需要重新评估 Commons Clause 再分发、motion 体积与 Hugeicons 替换，并单独批准。

## 11. 自检（计划阶段）

1. **去掉颜色后结构是否明显不同？** 是：无顶部胶囊、无环形、无时间轴、无手风琴；今日是“天数/周条→进行中→体重→模板”，训练是“顶栏→当前动作→大输入→组轨道→主操作”。
2. **视觉权重是否天数/次数优先？** 是：今日/历史/趋势首屏都是训练天数；容量只在详情/更多分析。
3. **每页是否一个主操作且在拇指区？** 是：`ThumbDock` 唯一主 CTA；训练页无 tab，CTA 固定底部。
4. **共享组件是否至少两页？** 是：AppFrame/ThumbDock/PageHead/WeekStrip/MetricLead/Segmented/StatusMark/WeightSheet/SheetFrame 均 ≥2 页；`SetCheck`/`SwipeRecord`/`BitmapGrid` 是单页业务控件，附理由。
5. **字段与操作是否有落点？** §5 + §7 已逐项覆盖；照片/历史体重是待确认缺口，未静默删除。
6. **深浅正文对比度？** 令牌按 ≥4.5 选取；B1 用脚本 + 实际截图复核。
7. **React Bits 是否改善操作？** 只保留选中底片、勾选绘制、双向滑动、状态图标、局部 8px 过渡；不制造等待，不改变提交时机。
8. **是否区分官方/适配/参考？** 是：A=0、B=5、C=候选 0；明确未复制源码。
9. **是否保持数据语义/用户数据/生产不变？** 是：只改表现层；不改 schema、同步、统计；生产发布另授权；快照已备。

---

**请你确认 Q1–Q3（阻塞）并给出 Q4–Q9 的意见。确认后我从 B1 开始，每批交付“改了什么 / 用了哪些效果 / 如何验证 / 还剩什么”。**
