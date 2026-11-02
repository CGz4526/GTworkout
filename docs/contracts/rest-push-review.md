# iPhone后台休息提醒实施审阅

日期：2026-10-31。状态：用户已具体批准，正在实施；上线回执前不视为正式可用。

## 用户体验与边界

“我的”新增后台休息提醒开关和发送测试提醒。iPhone需iOS16.4+、添加至主屏幕并主动点击授权；实际通知权限由用户自己确认。开启后完成正式组提交结束时间，后端到点向发起设备推送。加减时间更新同一任务，跳过/结束/删除训练/退出账号取消，通知点击打开对应训练。默认只提醒当前设备，避免全设备同时响。断网仍可训练，但明确显示后台提醒未同步，不能假称已安排。

通知仅“休息结束，可以开始下一组”，不含动作名、重量、账号或历史。网络、系统通知设置与专注模式可能延迟/屏蔽，不能保证系统闹钟精度；过期消息丢弃，不重放过期提醒。

## 拟新增V8（必须批准后才能放Flyway）

1. rest_push_subscription：随机id、user_id、device_id、endpoint唯一、p256dh/auth、启用状态、创建/更新时间、失效状态。每用户最多10设备。订阅为敏感能力地址，不在日志、普通导出、错误响应中回显；退出后停用，账号切换不能继承其他账号订阅。
2. rest_push_reminder：user_id、session_id、subscription_id、version、结束时间、状态、领取租约、尝试次数、最后错误码、更新时间；同训练/设备仅一个当前任务。关联现有账号训练与订阅，不修改live_set、历史快照、模板或旧迁移。终态按既有不删文件/数据规则保留，本轮不自动清理。

不迁移旧浏览器数据，不导入真实历史，不复用Agent任务预算或模型服务。

## API和可靠性

- GET /rest-push/config仅返回启用状态、公钥和能力，不暴露私钥。
- POST /rest-push/subscriptions登记本设备；POST停用、POST测试均须登录/CSRF/X-Expected-User校验并限流，不能覆盖他人endpoint。
- PUT /rest-push/reminders/{sessionId}/{deviceId}更新/取消，认证账号和原编辑设备双重限制；expectedVersion+幂等mutationId，0到600秒有界。返回服务端确认时间，不假成功。
- PostgreSQL事务存订阅/定时任务；独立小型有界轮询执行器，不占Agent执行线程。使用行锁与领取租约，发送前再次检查版本、活动训练、订阅状态与有效时间。HTTP调用有超时，无重定向。
- 404/410使订阅失效；429/5xx仅在短TTL内有限重试。外部推送不存在绝对exactly-once：使用稳定tag/Topic折叠重复，前端根据当前任务版本与结束时间抑制重复或过期展示。检查与发送之间仍可能发生取消竞争，不能承诺撤回已经交给系统的通知。
- endpoint仅允许已审阅主流推送服务HTTPS主机，拒绝端口/用户信息/回环/私网/DNS重绑定及重定向，阻止SSRF；公网推送出站是新外部传输。

## 前端与Worker

保留当前Workbox缓存，通过importScripts挂接专用公开worker（仅代码，无密钥）。push事件showNotification，notificationclick只允许同源受控训练路径。页面内提醒与系统推送尽量去重，不依赖后台setInterval或保持Service Worker存活。主动开关仅在用户手势触发系统授权，识别不支持、拒绝、未添加主屏幕及服务器未配置状态。

提醒状态由服务器确认；本机休息时间保持当前功能。独立提醒请求失败不阻塞逐组训练保存，页面显示重试入口。退出/完成/跳过包括取消失败提示；服务端有短TTL及训练状态兜底。

## 密钥、依赖与部署范围

拟引入经官方源码/许可和版本审阅的Java Web Push实现，不手写加密协议。仅项目依赖，不安装全局软件。VAPID公私钥在服务器生成，私钥仅root可读文件，Compose只通过运行时环境注入，不写.env、不回显、不进仓库；公开公钥可供订阅。现有生产Compose需新增推送运行时配置；不更改CI/CD，不更换数据库密码或模型密钥。VAPID contact使用已备案站点HTTPS地址，无需收集邮箱。

申请本批具体授权：V8两表隔离PostgreSQL验证，通过后备份执行正式V8；服务器生成/保护本项目VAPID密钥并为后端配置运行时注入；允许向浏览器订阅对应Apple等推送服务发出通用休息通知；验证后更新server/web，db容器/数据卷保持。密钥和订阅的轮换、删除不自动执行。

## 验收与完成标准

Maven Wrapper verify真实PG覆盖账户隔离、并发/版本、租约恢复、取消/加时、失效订阅、SSRF、有限重试；网关模拟，默认不联系真实推送平台。前端build/lint、Worker缓存兼容及合成页面检查。经批准后真实iPhone手动授权，测试锁屏到点、加减时、跳过、退出与重登、断网重连；桌面验收不冒充iPhone实测。生产先备份，保留旧镜像；不新增付费模型调用。

参考：https://webkit.org/blog/13878/ 及 https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers 。

实现补充：订阅记录绑定签入会话标识，投递前验证Spring Session未退出/过期；GET /rest-push/delivery/{id}?version=由Worker再次验证当前版本和账号。仅支持已审阅Apple/FCM/Mozilla的HTTPS精确主机，拒绝查询串、非默认端口、用户信息和重定向；DNS解析器在连接时检查全部地址。默认服务端独立线程轮询2秒，消息TTL最多30秒。
