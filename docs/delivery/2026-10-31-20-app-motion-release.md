# 全站动效实施与前端上线

2026-10-31。已按用户“批准实施，验收后仅前端上线”的授权完成。线上：[gtworkout.top](https://gtworkout.top/)，版本 `training-v1-20261031-b497f8e5`。

## 完成项

- 全部路由使用共享的短淡入、轻上移；不通过路径 key 重挂载训练或历史编辑组件，也不保留旧账号页面做退出动画。
- 数字输入、开始训练、动作/模板编辑、五处分类动作选择及历史删除确认统一进入/退出过渡。弹层通过 body Portal 和浏览器原生顶层显示，避免页面 transform 导致 fixed 定位偏移或被底部导航遮挡。
- 关闭过渡保留面板并阻止重复操作；嵌套弹窗共享滚动锁，最后关闭才恢复原滚动位置。模板/动作名称在弹窗打开后获得焦点，避免提前聚焦导致背景滚动。
- 体重编辑、旧资料导入、云端预览与教练结果接入内联动效；原生 details 增加可中断的高度过渡。含账号上下文的云端结果清除时立即移除内容。
- 尊重系统“减少动态效果”；保留现有休息卡动效，不因计时刷新重播。不增加依赖、不修改保存/同步、数据结构、通知 Worker 或推送配置。

实现集中在 `src/components/MotionLayer.tsx`、`src/lib/motion.ts`，参考 React Bits 的 [Animated Content](https://reactbits.dev/animations/animated-content) 和 [Fade Content](https://reactbits.dev/animations/fade-content) 思路，未复制第三方组件或引入 GSAP。

## 实际验证

- `npm run build`、`npm run lint` 通过。构建保留原有大包/动态导入提示，本批未做拆包。
- 同步20项、历史自动保存5项、训练录入6组、账号资源、动作筛选、模板4组、历史呈现契约通过。
- 新增 `node tests/contracts/check-motion.mjs`：减少动效、取消/监听清理、页面不残留 transform、嵌套及幂等滚动锁、原位置恢复通过。
- 隔离 PostgreSQL + 合成账号实看首页、趋势、历史、我的、动作库、模板管理/详情、自由训练准备、训练、历史编辑、补录及云服务；检查共享弹层、Escape、重复展开收起、浅/深主题与390px布局。
- 数字面板关闭后，背景从固定期间的 `top:-33px` 恢复至原 `scrollY:33`；训练重量90→新增组继承90→修改85、完成组及休息浮层正常；历史改名保存后显示“已同步到账号”。
- 跨标签退出时，原标签的打开弹窗立即消失，打开 dialog 数归零、滚动锁解除，旧模板内容不再显示。浏览器控制台未发现应用错误。
- 旧本地详情页的照片预览已接入，但当前普通历史使用账号详情页，因此兼容照片入口仅代码/构建检查；云端实看空备份状态，未生成模型任务或上传真实数据。原生浏览器确认、系统权限、键盘不受网页动效控制。

截图与合成验收资料：`.cache/ui-review/app-motion-20261031/`；最终窄屏截图 `mobile-dark-picker-final.png`。桌面窄屏不等同于 iPhone 实机。测试标签已关闭、视口已恢复、隔离环境已用 STOP 结束；未清除真实网站数据。

## 发布结果

- 发布包隔离 Nginx/TLS 检查30项通过；先核验基线 `71a9d6f3`，再备份并仅 `up --no-deps web`。
- 备份：`/opt/workout/backups/20261031T151927Z-Hme5tjF1`。这是服务器本机逻辑备份，不代表异地恢复演练。
- Web 健康，后端容器 `0f980556085f…`、数据库容器 `6793a828f381…` 在更新前后保持相同；schema 仍为 V8。未运行生产训练写入、迁移、密钥修改或 Git 推送。
- HTTPS 首页200；公开 JS、CSS、`sw.js`、`rest-push-worker.js` 的 SHA-256 全部与最终构建一致。
- 证据：`.cache/server-release/training-v1-20261031-b497f8e5/production-web-update.log`、`public-asset-verification.json`。保留旧版本、镜像与数据库卷。

手机关闭并重新打开桌面 App 获取更新，无需清除网站数据；iPhone 真机的手感、软键盘与系统减少动效仍可继续实用观察。
