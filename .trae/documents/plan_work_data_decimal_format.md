# 计划：作业数据管理中实际量和时长保留2位小数

## 任务概述
在作业数据管理表格中，将"实际量"和"时长"列的数据显示调整为保留2位小数。

## 分析

### 当前代码位置
文件：`e:\Desktop\数据展示1119\index.html`

### 需要修改的位置

#### 1. 主表格数据显示 (第159-160行)
当前代码：
```html
<td>{{ record.actual_amount }}</td>
<td>{{ record.work_duration }}h</td>
```

修改为：
```html
<td>{{ Number(record.actual_amount || 0).toFixed(2) }}</td>
<td>{{ Number(record.work_duration || 0).toFixed(2) }}h</td>
```

### 参考现有实现
项目中已有类似实现，在损耗统计表格中使用了相同的格式化方式：
- 第263行：`{{ Number(r.person_days).toFixed(2) }}`
- 第287行：`{{ Number(s.days).toFixed(2) }}`

## 实施步骤

1. **修改主表格中实际量的显示**
   - 文件：`index.html`
   - 行号：159
   - 将 `{{ record.actual_amount }}` 改为 `{{ Number(record.actual_amount || 0).toFixed(2) }}`

2. **修改主表格中时长的显示**
   - 文件：`index.html`
   - 行号：160
   - 将 `{{ record.work_duration }}h` 改为 `{{ Number(record.work_duration || 0).toFixed(2) }}h`

## 注意事项
- 使用 `|| 0` 处理可能的 null/undefined 值，避免显示 "NaN"
- 保持与项目现有代码风格一致
- 在线表格中的输入框不需要修改，因为输入框需要保持原始数值精度
