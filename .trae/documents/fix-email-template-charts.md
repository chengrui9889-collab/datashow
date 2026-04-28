# 邮件模板图表自动加载修复计划

## 问题分析

### 当前问题
1. **图表 key 映射错误**：`generateChartsHtml()` 函数中使用 `toLowerCase()` 导致图表 key 不匹配
   - `config.id = 'chartWorkDays'` → 转换为 `'workdays'`
   - 但实际存储的 key 是 `'workDays'`（驼峰命名）

2. **图表未在预览时显示**：`buildEmailTemplate()` 函数中图表部分只显示占位文本，实际图表只在发送时才生成

### 图表存储 key 映射关系
| 图表 ID | 存储 Key |
|---------|----------|
| chartPersons | persons |
| chartWorkDays | workDays |
| chartOutputValue | outputValue |
| chartAvgValue | avgValue |
| chartAchievementRatio | achievementRatio |
| chartTrend | trend |
| chartPie | pie |

## 修复方案

### 步骤 1: 修复 `generateChartsHtml()` 函数中的 key 映射
修改图表配置，直接使用正确的 key 而非动态转换：

```javascript
const chartConfigs = [
  { key: 'persons', title: '各学校人员数量对比' },
  { key: 'workDays', title: '学校人天对比' },
  { key: 'outputValue', title: '学校产值对比' },
  { key: 'avgValue', title: '学校人均产值对比' },
  { key: 'achievementRatio', title: '学校产值达标比对比' },
  { key: 'trend', title: '本周 vs 上周期趋势' },
  { key: 'pie', title: '产值分布占比' }
];
```

### 步骤 2: 修改 `buildEmailTemplate()` 函数
将图表生成逻辑集成到模板构建中，使邮件正文在预览时就能显示图表：

1. 创建异步版本的模板构建函数 `buildEmailTemplateAsync()`
2. 在构建模板时调用 `generateChartsHtml()` 获取图表 HTML
3. 将图表 HTML 嵌入到邮件正文中

### 步骤 3: 优化图表生成时机
- 在 `openEmailModal()` 中确保图表已渲染完成后再构建模板
- 添加图表加载状态提示

## 实现步骤

### Task 1: 修复图表 key 映射
- 修改 `generateChartsHtml()` 函数中的 `chartConfigs` 配置
- 使用直接的 key 映射而非动态转换

### Task 2: 实现异步模板构建
- 创建 `buildEmailTemplateAsync()` 异步函数
- 在模板构建时生成并嵌入图表 Base64 图片
- 替换占位文本为实际图表内容

### Task 3: 更新调用链
- 修改 `initQuillEditor()` 调用异步版本
- 修改 `openEmailModal()` 确保数据加载完成后再构建模板

### Task 4: 添加加载状态
- 在图表生成过程中显示加载提示
- 图表加载完成后更新邮件正文

## 预期效果
1. 打开邮件弹窗时，邮件正文自动包含完整的图表内容
2. 图表以 Base64 图片形式嵌入，支持在邮件客户端正常显示
3. 用户可以在预览界面直接看到完整的邮件内容（包含图表）
