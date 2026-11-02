# 默认热身与休息入场动效

本机完成，尚未上线。新模板训练按动作名为深蹲/硬拉/卧推及常见英文名配置1个热身组，其余0；覆盖新展开时的模板热身数量，不重写模板存储或已有训练。新添动作缺省同规则，显式非模板配置仍兼容。

休息卡片共用380ms上浮24px、淡入、轻回弹，支持prefers-reduced-motion，不依赖第三方运行时，不改变计时与保存。设计参考React Bits Animated Content：https://www.reactbits.dev/animations/animated-content 。

构建、lint及模板4组契约通过，补充指定动作及非热身动作断言。动效实际浏览器/手机验收待补，未宣称已实机验证；发布需单独批准。


## 上线补充
用户批准后已隔离页面确认卧推默认1热身/1正式，完成正式组后休息面板实际动画rest-arrive/0.38s。仅Web上线training-v1-20261031-48ec9a72，server/db容器保持，schema仍V7；30项包检查与公网资源摘要一致。发布前逻辑备份路径见.cache/review/warmup-motion-production.log，旧版本保留。前文待验收/未上线为当时状态，以此为准。
