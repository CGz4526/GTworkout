# GT Workout 视觉系统更新方案

日期：2026-10-30。状态：用户已确认本机实施，保留布局但主色改浅蓝；力量/有氧历史卡分别加强完整边框，休息中性。下方绿色/暖砂色为原始提案，均由本节覆盖，生产发布未获本轮授权。

## 用户确认修订

浅色背景#F2F6FC、白卡片、主动作#245FA4；深色背景#101923、卡片#192635、主动作浅蓝#A8D3FF且用深字。力量重点蓝色、有氧重点柔紫色，完整边框与图标同步；休息仅中性色细边。共享令牌统一按钮、导航、图表、休息和主题状态栏；保留现有业务入口和功能。

## 问题与判断

当前问题是视觉系统不统一：卡片大面积同色同形，主次对比弱；小图标过细且语义不直观；标签和月历使用不同语言；新增功能持续叠加CSS，导致局部修补难以形成完整风格。本轮要建立统一令牌和组件，而不是继续在index.css末尾叠覆写。

uipro-cli是安装设计技能的工具，不是自动美化引擎。本轮未全局安装或覆盖现有技能；从官方上游提交28b3b8dee8c976df4fa3e94aed4e092ad43fcb03读取并审阅Python检索脚本和设计数据，以合成产品描述运行设计系统/材质/图标/React检索。两次整体检索均偏营销页，未采纳大海报、重复CTA与游戏化建议；显式style查询命中Soft UI Evolution，用作柔和层次、清晰对比和轻动效的参考。最终色板和布局是结合实际训练流程作出的设计判断，不声称由工具自动保证质量。

## 定稿建议：石墨、冰川绿与雾白

| 角色 | 深色 | 浅色 |
|---|---|---|
| 页面 | #101715 | #F2F4F1 |
| 卡片 | #1A2420 | #FFFFFF |
| 次级表面 | #222F28 | #EAF0EB |
| 主文字 | #F1F5EF | #172A22 |
| 次级文字 | #A5B4A9 | #53665A |
| 主动作 | #B9F4CF，深色字 | #245D44，白字 |
| 力量 | #EAC49A | #81552A |
| 有氧 | #86D7E6 | #136678 |
| 休息 | #AFB8C1 | #59636F |

卡片采用细高光边、低强度阴影及少量表面渐变；大面积数据卡保持实底。毛玻璃仅用于浮动底部导航、弹层遮罩与休息浮层，提供不支持backdrop-filter时的实底回退。禁用持续运行的粒子、WebGL背景、鼠标拖尾和强3D倾斜。

数字采用系统无衬线、tabular-nums及清晰大小层级；中文沿用本地系统字体，不为装饰加载外网字体。圆角统一为卡片24、控件14、标签10；控件至少44px。主动作显著，次级操作不再争用实底色。

## 图标与信息语义

使用Phosphor Duotone统一图标家族，力量Barbell、有氧SneakerMove、休息MoonStars；导航House/ChartBar/ClockCounterClockwise/UserCircle。品牌主色与训练类型色分开，24px主体图标、18px辅助图标、32–40px图标底座；颜色、形状及文字共同传意。不用emoji作为功能图标。原型内嵌官方SVG并附MIT许可，正式落地只引入选中的图标，避免全量包。

## 各页布局

- 训练：首页主动作卡、今日体重和用户已有预设模板；不添加营销海报、虚假成就或新指标。主卡可表达有训练时的继续状态。模板先预览再开始，保留编辑。
- 趋势：训练概览继续置顶，六周频率柱图和体重曲线保持现有统计口径；月历用统一类型语义，明确休息灰底月亮、未记录短横、未来空心。图表只强化当前筛选/选中数据，不循环重播。
- 历史：日期分组、紧凑类型图标、训练名与关键数字形成清晰扫描顺序；详情使用摘要和动作卡片，保留上一批全部修订功能。
- 训练中：当前动作与重量/次数/RPE是视觉核心；热身、组完成状态与正式组有清楚层次。休息浮层用高对比大数字，不将可读性让给玻璃效果。
- 我的、动作库、模板、体重录入：统一表单、搜索、部位筛选、空状态和弹层，不增加多余选项。

## React Bits取舍

参考AnimatedContent的短距离入场、GlassSurface的表面分层、Dock的选中态连续性及SpringCheck的完成反馈。正式实现优先复用轻量CSS/SVG和现有React，不直接安装整套组件。原型是独立实现，未复制React Bits组件源码；若后续选用其源码，保留来源并遵循MIT + Commons Clause许可，检查组件依赖和Safari降级。

导航选中滑块约220ms；面板入场220ms、退出160ms；组完成反馈约180ms；仅用户触发时响应。减少动态偏好下关闭位移、缩放和数字滚动，内容立即可见；不重挂载训练页、不打断计时、不让hover成为手机唯一操作入口。

## 实施与验收

先在本机替换共享令牌、图标与基础组件，再分批适配训练/趋势/历史/详情及次级页；不改API、数据schema、迁移、备份格式、统计定义、登录期限或用户模板内容。未来新建src/components/ui/或图标目录前先登记具体结构。保留原有未提交修改，不进行Git操作或生产发布；本轮生产部署需另按项目红线批准。

验证范围：TypeScript/build/lint、受影响的现有契约；320/390/768/1440宽度、深浅主题、减少动态模式、键盘焦点；真实可读性与滚动/定位；模板预览、动作增删、热身/RPE、重量继承、休息增减、历史编辑、体重、登录与同步不退化。iPhone毛玻璃与键盘需实机复核，不以桌面窄屏替代。

## 原型边界与资料

原型：当前会话visualizations目录下visual-refresh.html。仅合成数据及内存交互；支持板块、深浅主题、模板预览、组完成与休息浮层、历史详情展示；不是已经接入账号的正式实现，不读写真实数据。

- CLI说明：https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/cli/README.md
- 设计技能：https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md
- React Bits：https://www.reactbits.dev/get-started/introduction
- AnimatedContent：https://www.reactbits.dev/animations/animated-content
- GlassSurface：https://www.reactbits.dev/components/glass-surface
- Dock：https://www.reactbits.dev/components/dock
- 图标与许可：https://github.com/phosphor-icons/core

研究输出、固定上游文件、图标许可及截图留.cache/ui-review/visual-refresh-20261030/，不清理、不进入生产资源。


## 2026-10-30 发布补充

用户随后明确批准上线，已仅更新gtworkout.top的Web为d96eb143；详见docs/delivery/2026-10-30-06-light-blue-production-release.md。上方未发布状态为实施时的历史边界，已由本节覆盖。
