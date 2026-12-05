# 2026-11-02 训练页动作快捷按钮与 dock 重构

- 状态：**本机完成并通过验证，尚未生产发布**（发布需单独批准）。
- 触发：用户要求把「更多」里的添加动作变成快捷按钮加到动作旁边，取消「更多」按键，结束训练变成独立按键，替换动作直接不要，移除动作改为独立按键。

## 改动

### `src/pages/ActiveWorkout.tsx`

1. **动作级快捷按钮**：在动作名下方新增 `.lift-exercise-actions` 区域，包含「+ 添加动作」和「🗑 移除动作」两个按钮。点击「添加动作」直接打开动作选择器；点击「移除动作」走既有确认弹层。
2. **顶栏结束按钮**：右上角「⋯」更多按钮改为「✕」结束训练按钮，点击直接触发结束确认。
3. **底部 dock 双按钮**：`.lift-dock` 从单按钮改为 `.lift-dock-row` 双按钮布局——左侧「结束训练」（`.lift-secondary`），右侧主操作（完成本组 / 加一组 / 结束休息 / 取消完成）。
4. **lift-actions 精简**：移除「更多」按钮，只保留「删除本组」和「备注」。
5. **SheetFrame 更多弹层**：移除「替换当前动作」入口；弹层本身仍保留（代码中 `moreOpen` 状态和 SheetFrame 组件未删，但已无入口触达）。
6. **删除 `requestReplace`**：替换功能完全移除，相关函数和确认分支不再使用。

### `src/index.css`

- 新增 `.lift-exercise-actions`、`.lift-exercise-btn`、`.lift-exercise-btn.is-danger` 样式。
- 新增 `.lift-dock-row`（flex 双按钮容器）、`.lift-secondary`（结束训练次级按钮）样式。
- `.lift-primary` 从 `width: 100%` 改为 `flex: 1`，适应双按钮布局。

未改数据库 schema、同步协议、组语义、模板存储格式或统计口径。

## 验证

- `npm run build`、`npm run lint` 通过；`tests/contracts/` 19 个检查全部通过。
- 合成账号 + 真实构建（`.cache/ui-review/a-cockpit-20261102/exercise-actions-dock/`）：
  - 动作级快捷按钮：「添加动作」「移除动作」均存在且可见；
  - 底部 dock：「结束训练」+「完成本组」双按钮布局；
  - 顶栏：「返回」+「结束训练」（✕），无「更多」按钮；
  - lift-actions：只有「删除本组」「备注」，无「更多」；
  - 无横向溢出，无控制台报错。

## 未做 / 待确认

- 「更多」SheetFrame 组件和 `moreOpen` 状态仍保留在代码中（只是没有入口触达）；如果需要彻底删除这些死代码，请确认。
- 替换动作功能已完全移除（`requestReplace` 函数已删）；如果后续需要恢复，需要重新实现。
- 有氧训练页面不受本次改动影响（顶栏无结束按钮、dock 仍为单按钮）。