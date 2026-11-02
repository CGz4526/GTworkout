# 2026-11-02 iPhone 数字输入键盘

- 状态：**已发布到 gtworkout.top（Web only）**。
- 版本：`training-v1-20261102-0992efea`（上一版 `training-v1-20261102-22214334`）。
- 触发：用户反馈 iPhone 上输入重量、次数等数字时弹出的是全键盘，希望弹数字键盘。

## 原因

训练页的重量/次数/RPE 走 `NumberWheel` 的「键盘」模式。它原来用 `type="number"`，并且在 `useEffect` 里**程序化聚焦**输入框——iOS 只在用户手势内真正点中输入框时才按 `inputmode` 决定键盘类型；组件挂载后再聚焦，容易落到默认（字母）键盘。此外 `type="number"` 在部分 iOS/第三方键盘下本身也不稳定。

## 改动

- `src/components/NumberWheel.tsx`
  - 键盘模式输入框改为 iOS 最稳的写法：`type="text"` + `inputMode="decimal|numeric"` + `pattern` + `enterKeyHint="done"` + `autoComplete/autoCorrect/autoCapitalize/spellCheck` 全关。
  - 小数位（重量 2.5、RPE 0.5）用 `decimal`，整数（次数、组间歇）用 `numeric`；输入时即时过滤字母、中文和多余小数点（中文逗号也按小数点处理）。
  - 聚焦从 `useEffect` 改为 `useLayoutEffect`：React 提交阶段同步执行，仍在点「键盘」/点重量按钮的同一个用户手势里，iOS 才按 `inputmode` 弹数字键盘。
  - 滚轮模式、清空、单位、完成/取消逻辑不变。
- `src/pages/AccountSessionDetail.tsx`、`src/pages/AddSession.tsx`：数字输入框补显式 `inputMode`（重量/距离 `decimal`，次数/时长 `numeric`），历史编辑与补录在 iOS 上也优先要数字键盘。
- 未改任何数据字段、校验规则（仍由原有 `Number()` 解析 + 上下限夹取）或保存逻辑。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 合成训练在真实构建上验收（`.cache/ui-review/a-cockpit-20261102/numeric-keyboard/`）：
  - 点「第 1 组重量」：键盘模式输入框为 `type=text`、`inputmode=decimal`、`pattern=[0-9]*[.,]?[0-9]*`、`enterkeyhint=done`，且聚焦在输入框上。
  - 输入 `abc62.5.9` 被过滤成 `62.59`；输入 `62.5` 点完成后重量显示 62.5 kg。
  - 点「第 1 组次数」→ 切「键盘」：输入框 `inputmode=numeric`、`pattern=[0-9]*`，输入 10 后次数显示 10。
  - 无控制台报错。
- 说明：headless Chrome 看不到 iOS 软键盘本身，这里验证的是决定键盘类型的属性与聚焦时机，**最终键盘形态需要 iPhone 实机确认**。

## 发布

- 本机：`prepare-web-revision.ps1` 构建新 web 镜像（沿用基线 server/db 镜像），`check-server-package.ps1` 30 项通过，`stage-server-release.ps1 -AllowExistingProduction` 仅暂存。
- 服务器：`approved-web-update.sh` 先做数据库逻辑备份 `/opt/workout/backups/20261102T061208Z-PUajleTK`，再 `up -d --no-deps web`；server/db 容器 ID 与镜像更新前后完全相同，web healthy 后写入新 active-release。
- 线上 `index-DpB3X8WI.js`（CSS 未变）的 SHA-256 与本地 `dist` 一致，JS 内含数字输入的 `pattern`；`/`、`/history`、`/stats`、`/exercises`、`/templates`、`/settings`、`/add-session` 均 200；`sw.js` 已预缓存新 JS。
- 未迁移 schema、未重建 server/db、未调用真实模型、未清理旧版本或备份、未 Git commit/push。

## 未做 / 待确认

- iOS 软键盘的实际形态只能在 iPhone 上确认；本次线上验证的是输入框属性、聚焦时机与资源哈希。
- 历史编辑/补录仍是 `type="number"` + 显式 `inputMode`，没有改成 text + 手写数字过滤；如果实机在这些页面仍弹全键盘，可以按 NumberWheel 的写法继续改。
- 未引入自定义数字键盘，仍使用系统键盘。
