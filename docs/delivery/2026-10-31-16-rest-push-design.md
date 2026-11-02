# 后台休息推送设计

已检查现状：前端setInterval触发new Notification，后台冻结后不能准时触发；现有持久任务主要服务快照/Agent，休息提醒需独立有界执行器。现有Workbox可挂接push worker而保持缓存策略。

已完成具体方案docs/contracts/rest-push-review.md，包含V8两表、设备级订阅、版本取消/短TTL、SSRF防护、VAPID凭据和生产范围。尚未创建迁移、密钥、订阅或运行外部推送；待用户具体批准再实施。纯文档检查，无需构建。
