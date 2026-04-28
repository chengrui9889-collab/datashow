# 学校汇总统计计算逻辑修复计划

## 问题分析

根据用户反馈，当前实现中以下4个字段的计算逻辑存在错误：

### 1. 整体产出人天
**当前错误实现**：
- 使用 `work_duration / 8.0` 直接计算
- 未考虑项目和角色的标效

**正确计算逻辑**：
- 查询该学校在统计周期内的所有作业记录
- 累加每个项目每个角色的实际量数据
- 将每个项目每个角色的实际量除以对应的订单管理中的标效得到每个项目每个角色的产出人天
- 累加每个项目每个角色的产出人天，得到整体产出人天
- 结果保留2位小数

### 2. 整体产值
**当前错误实现**：
- 使用 `实际量 / 标效 * 500` 计算

**正确计算逻辑**：
- 每个学校的整体产出人天乘以一个数值
- 如果学校字段为"xx基地"，就乘以96.15，否则就乘以95.24

### 3. 产值达成率
**当前错误实现**：
- 目标产值 = 在职人数 * 500
- 未考虑实际出勤情况

**正确计算逻辑**：
- 目标产值 = 周期内的出勤报备中的"应到"数据进行累加 * 系数（如果学校字段为"xx基地"，就乘以96.15，否则就乘以95.24）
- 产值达成率 = (整体产值 ÷ 目标产值) × 100%
- 如果目标产值为0，则返回0
- 结果保留2位小数，以百分比形式展示

### 4. 产值达标比
**当前错误实现**：
- 个人目标固定为500
- 未考虑实际作业天数

**正确计算逻辑**：
- 统计每个作业人员的个人产值和目标：
  1. 按人员ID分组统计
  2. 对每个人员，分别累加其各项目角色所有作业记录的实际量
  3. 各项目角色的实际量/对应订单管理中的标效得到各项目的产出人天
  4. 累加各项的产出人天 * 系数（如果学校字段为"xx基地"，就乘以96.15，否则就乘以95.24），得到个人的产值
  5. 个人产值目标 = 周期内作业天数 * 系数（如果学校字段为"xx基地"，就乘以96.15，否则就乘以95.24）
- 统计达标人数：个人产值 ≥ 个人目标产值的人数
- 产值达标比 = (达标人数 ÷ 有作业记录的总人数) × 100%
- 如果总人数为0，则返回0
- 结果保留2位小数，以百分比形式展示

## 数据模型依赖

### 关键数据表
1. **WorkRecord** (作业记录表)
   - `date`: 作业日期
   - `person_id`: 人员ID
   - `project`: 项目名称
   - `role`: 角色
   - `actual_amount`: 实际作业量

2. **OrderItem** (订单管理表)
   - `settle_month`: 结算月份 (YYYY-MM)
   - `project_level2`: 二级项目
   - `role`: 角色
   - `standard`: 标效

3. **AttendanceReport** (出勤报备表)
   - `date`: 日期
   - `school`: 学校
   - `should_count`: 应到人数

4. **Person** (人员信息表)
   - `school`: 学校

## 实施步骤

### 步骤1：修改整体产出人天计算逻辑
**文件**：`app.py` - `get_school_summary_statistics()` 函数

**修改内容**：
```python
# 修改前
total_work_days = sum(
    (record.work_duration or 0) / 8.0 if record.work_duration else 0
    for record in work_records
)

# 修改后
total_work_days = 0
for record in work_records:
    if record.project and record.role and record.date:
        month_str = record.date.strftime('%Y-%m')
        order = OrderItem.query.filter(
            OrderItem.settle_month == month_str,
            OrderItem.project_level2 == record.project,
            OrderItem.role == record.role
        ).first()
        if order and order.standard and order.standard > 0:
            work_days = (record.actual_amount or 0) / order.standard
            total_work_days += work_days
```

### 步骤2：修改整体产值计算逻辑
**文件**：`app.py` - `get_school_summary_statistics()` 函数

**修改内容**：
```python
# 修改前
total_value = 0
for record in work_records:
    if record.project and record.role and record.date:
        month_str = record.date.strftime('%Y-%m')
        order = OrderItem.query.filter(
            OrderItem.settle_month == month_str,
            OrderItem.project_level2 == record.project,
            OrderItem.role == record.role
        ).first()
        if order and order.standard and order.standard > 0:
            value = (record.actual_amount or 0) / order.standard * 500
            total_value += value

# 修改后
# 根据学校名称确定系数
coefficient = 96.15 if school == 'xx基地' else 95.24
total_value = total_work_days * coefficient
```

### 步骤3：修改产值达成率计算逻辑
**文件**：`app.py` - `get_school_summary_statistics()` 函数

**修改内容**：
```python
# 修改前
target_value = active_persons * 500
achievement_rate = round((total_value / target_value * 100), 2) if target_value > 0 else 0

# 修改后
# 查询周期内的出勤报备数据，累加"应到"数据
attendance_records = AttendanceReport.query.filter(
    AttendanceReport.school == school,
    AttendanceReport.date >= start_date,
    AttendanceReport.date <= end_date
).all()

total_should_count = sum(record.should_count or 0 for record in attendance_records)
coefficient = 96.15 if school == 'xx基地' else 95.24
target_value = total_should_count * coefficient

achievement_rate = round((total_value / target_value * 100), 2) if target_value > 0 else 0
```

### 步骤4：修改产值达标比计算逻辑
**文件**：`app.py` - `get_school_summary_statistics()` 函数

**修改内容**：
```python
# 修改前
person_work_stats = {}
for record in work_records:
    person_id = record.person_id
    if person_id not in person_work_stats:
        person_work_stats[person_id] = {'value': 0, 'target': 0}
    
    if record.project and record.role and record.date:
        month_str = record.date.strftime('%Y-%m')
        order = OrderItem.query.filter(
            OrderItem.settle_month == month_str,
            OrderItem.project_level2 == record.project,
            OrderItem.role == record.role
        ).first()
        if order and order.standard and order.standard > 0:
            value = (record.actual_amount or 0) / order.standard * 500
            person_work_stats[person_id]['value'] += value
            person_work_stats[person_id]['target'] += 500

# 修改后
coefficient = 96.15 if school == 'xx基地' else 95.24
person_work_stats = {}

for record in work_records:
    person_id = record.person_id
    if person_id not in person_work_stats:
        person_work_stats[person_id] = {
            'work_days': 0,      # 个人产出人天
            'work_dates': set()  # 作业日期集合（用于计算作业天数）
        }
    
    # 记录作业日期
    if record.date:
        person_work_stats[person_id]['work_dates'].add(record.date)
    
    # 计算个人产出人天
    if record.project and record.role and record.date:
        month_str = record.date.strftime('%Y-%m')
        order = OrderItem.query.filter(
            OrderItem.settle_month == month_str,
            OrderItem.project_level2 == record.project,
            OrderItem.role == record.role
        ).first()
        if order and order.standard and order.standard > 0:
            work_days = (record.actual_amount or 0) / order.standard
            person_work_stats[person_id]['work_days'] += work_days

# 计算个人产值和个人目标产值
achieved_count = 0
for person_id, stats in person_work_stats.items():
    personal_value = stats['work_days'] * coefficient
    work_days_count = len(stats['work_dates'])
    personal_target = work_days_count * coefficient
    
    if personal_target > 0 and personal_value >= personal_target:
        achieved_count += 1

total_workers = len(person_work_stats)
achievement_ratio = round((achieved_count / total_workers * 100), 2) if total_workers > 0 else 0
```

### 步骤5：测试验证
**测试要点**：
1. 验证整体产出人天计算是否正确（实际量/标效）
2. 验证整体产值计算是否正确（产出人天 * 系数）
3. 验证产值达成率计算是否正确（基于出勤报备数据）
4. 验证产值达标比计算是否正确（基于个人作业天数）
5. 验证"xx基地"和其他学校的系数差异
6. 验证除零处理是否正确

## 风险评估

### 潜在风险
1. **数据完整性风险**：
   - 出勤报备数据可能不完整
   - 订单管理中标效数据可能缺失

2. **性能风险**：
   - 增加了出勤报备查询，可能影响性能
   - 需要确保数据库索引优化

3. **兼容性风险**：
   - 学校名称判断逻辑需要精确匹配"xx基地"

### 缓解措施
1. 对缺失数据进行容错处理（返回0或跳过）
2. 确保数据库索引优化（已在模型中定义）
3. 明确学校名称判断逻辑，确保大小写和空格处理

## 验收标准

1. ✅ 整体产出人天 = Σ(各项目角色实际量 / 对应标效)
2. ✅ 整体产值 = 整体产出人天 × 系数（xx基地: 96.15, 其他: 95.24）
3. ✅ 产值达成率 = (整体产值 / (Σ应到人数 × 系数)) × 100%
4. ✅ 产值达标比 = (达标人数 / 有作业记录总人数) × 100%
5. ✅ 所有除法操作都有除零保护
6. ✅ 所有数值保留2位小数
7. ✅ 前端显示正常，无错误提示
