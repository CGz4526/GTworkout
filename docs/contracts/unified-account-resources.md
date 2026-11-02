# 统一账号资料V6审阅

日期：2026-10-29；状态：用户已单独批准，V6已在隔离PostgreSQL及正式workout-prod库执行，V1–V5未修改。

补充：模板移除以document.archived标记同步，不删除行；列表隐藏已归档模板。现有live_exercise的version用于新增动作编辑PUT接口，保留关联历史快照；动作归档删除及动作说明字段同步不在本批内。

为实现模板及每日体重跨设备同步，拟新增account_resource表：user_id UUID外键app_user，kind限定TEMPLATE/WEIGHT，resource_key varchar(128)，document jsonb对象，version bigint正数，updated_at timestamptz，主键(user_id,kind,resource_key)。仅新增该表，不修改训练表、原备份或旧WorkoutDB。照片附件不包含在此迁移内，另行设计。

API限定当前鉴权账号：GET /api/v1/account-resources/{kind} 全量有界列表；PUT /api/v1/account-resources/{kind}/{key} 使用expectedVersion与完整document，版本冲突409，不以设备时间覆盖。TEMPLATE验证模板名称、动作ID/名称、组次/热身/休息边界；WEIGHT以本地日期为key、体重正数不超过1000。单账号每类最多1000/20000项，限制请求大小。暂不提供自动删除及后台清理。

独立账号IndexedDB增加resources缓存及单独资源队列（version2），保留sessions/exercises/outbox/meta及原WorkoutDB。登录同步优先提交已保存的本机待同步项，再拉取；按账号隔离，冲突保留草稿并提示。登录不自动认领其他origin数据。

验证先在Testcontainers PostgreSQL执行V6，覆盖身份隔离、版本冲突、写后读取与重启；前端隔离合成缓存验证断网重试及换号。

拟生产执行目标仅120.48.174.63上的workout-prod专用库；执行前备份，镜像及旧卷保留。需用户单独批准schema及生产执行，并批准最终镜像更新。

用户此前指定的旧备份中7个模板和31条体重，只有获得本次明确授权才通过账号API补充导入；重复数据先预览，不覆盖已修改资料。原文件与照片保留。
