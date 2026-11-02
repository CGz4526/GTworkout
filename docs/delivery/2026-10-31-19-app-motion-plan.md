# 全站动效方案及交互预览

已按用户确认关闭通知重复问题排查。已盘点App路由及现有零散弹层/关键帧，形成docs/app-motion-plan.md；参考React Bits官方Animated Content/Fade Content，制作既有visualizations目录app-motion-preview.html合成交互原型。

覆盖方案：全部页面路由、底部/居中/全屏弹层进入与退出、折叠过渡和减少动态效果。明确Portal避免fixed偏移、不key重挂载训练、保留滚动/保存/同步/手势。原型无API/IndexedDB/账号读写，无新增依赖。实际浏览器检查页面切换、面板打开和关闭，截图在.cache/ui-review/app-motion-20261031/。

当前正式React页面、数据库、生产未修改；大改动待用户确认后实施。纯文档/原型检查与git diff --check，不以原型代替正式页面验收。
