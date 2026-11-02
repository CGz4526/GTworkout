# 精简预设模板预览

日期：2026-10-31。状态：用户批准后已上线。

- TemplateDetail移除工作组/次数步进器与相关组类型提示；概览仅保留动作数量。保留动作增删、排序、休息时长设置和开始训练。
- 不重置已有defaultSets/defaultReps/warmupSets，不修改模板存储、训练展开、统计或数据库。训练中仍可加减组并编辑次数。
- build（含TypeScript）、lint、手势/模板图标契约通过；隔离真实页面核对精简布局，并点击开始确认原配置展开为1组，次数/重量/RPE及添加组入口仍存在。
- 合成截图：`.cache/ui-review/history-cleanup-20261031/simple-template-preview.png`。测试环境已停止，不影响线上账号。
- 用户明确批准上线，发布`training-v1-20261031-76b9a4e2`，仅Web更新且健康；server/db容器ID保持，schema仍V7，训练/动作明细/组/资料数量仍122/500/1701/41。备份位于`/opt/workout/backups/20261031T060221Z-Hq1XWZKl`，旧版本及镜像保留。30项发布包检查通过，公网JS/CSS摘要与本机dist一致。关闭重开PWA即可更新，无需清除数据。
