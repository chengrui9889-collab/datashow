# 作业量 TOP 3 排序逻辑调整计划

## 需求概述
修改"作业量 TOP 3"卡片的排序和展示逻辑：
1. **主要排序**：按目标量完成度（实际量/目标量）降序排列
2. **次要展示**：作业量作为辅助信息展示
3. **降级策略**：如果没有目标量（target_amount = 0 或 null），则按作业量降序展示

## 当前实现分析

### 后端 (`app.py`)
- 接口：`/api/statistics/dashboard`
- 当前排序逻辑（第2421-2436行）：
  ```python
  top_persons = top_persons_q\
   .group_by(Person.id, Person.name, Group.name, Person.avatar)\
   .order_by(db.func.sum(WorkRecord.actual_amount).desc())\
   .limit(3).all()
  ```
- 仅按 `actual_amount` 降序排序，未考虑目标完成度

### 前端 (`assets/app.js`)
- 渲染逻辑（第179-206行）：
  ```javascript
  const top3 = (stat.top_persons || []).map(p => ({ 
    name: p.name, 
    group: p.group_name || '—', 
    score: Number(p.total) || 0, 
    avatar: p.avatar || '' 
  }));
  ```
- 显示格式：`score` 作为作业量，未展示完成度

## 实施步骤

### 步骤1：修改后端查询逻辑

**文件**: `app.py`（第2420-2436行）

**修改内容**:
1. 修改查询，同时获取 `actual_amount` 和 `target_amount` 的汇总
2. 计算完成度 = actual_amount / target_amount（目标量为0时完成度为0）
3. 使用 Python 在内存中排序：
   - 优先按完成度降序
   - 完成度相同或为0时，按作业量降序
4. 返回数据增加 `completion_rate`（完成度百分比）字段

**新查询逻辑**:
```python
# 查询人员作业量和目标量
top_persons_q = db.session.query(
    Person.id,
    Person.name,
    Group.name.label('group_name'),
    Person.avatar.label('avatar'),
    db.func.sum(WorkRecord.actual_amount).label('total_actual'),
    db.func.sum(WorkRecord.target_amount).label('total_target')
).join(WorkRecord, Person.id == WorkRecord.person_id)\
 .outerjoin(Group, Person.group_id == Group.id)
# ... 过滤条件保持不变 ...

# 获取所有人员数据（不限制数量）
all_persons = top_persons_q\
 .group_by(Person.id, Person.name, Group.name, Person.avatar)\
 .all()

# 计算完成度并排序
def calc_completion(actual, target):
    if target and target > 0:
        return (actual or 0) / target
    return 0

person_list = []
for p in all_persons:
    actual = p.total_actual or 0
    target = p.total_target or 0
    completion = calc_completion(actual, target)
    person_list.append({
        'id': p.id,
        'name': p.name,
        'group_name': p.group_name or '',
        'avatar': p.avatar or '',
        'total': int(actual),
        'target': int(target),
        'completion_rate': round(completion * 100, 1)
    })

# 排序：优先按完成度降序，完成度为0时按作业量降序
person_list.sort(key=lambda x: (x['completion_rate'], x['total']), reverse=True)
top_persons = person_list[:3]
```

### 步骤2：修改前端渲染逻辑

**文件**: `assets/app.js`（第466行及第179-206行）

**修改内容**:
1. 数据映射增加 `completion_rate` 和 `target` 字段
2. 渲染时主要显示完成度百分比
3. 作业量作为次要信息展示

**新渲染逻辑**:
```javascript
// 数据映射（第466行附近）
const top3 = (stat.top_persons || []).map(p => ({ 
  name: p.name, 
  group: p.group_name || '—', 
  score: Number(p.total) || 0,
  target: Number(p.target) || 0,
  completion_rate: Number(p.completion_rate) || 0,
  avatar: p.avatar || '' 
}));

// 渲染逻辑（第179-206行）
li.innerHTML = `
  ${avatarHTML}
  <div class="info"><div class="name">${t.name} <em>${t.group}</em></div></div>
  <span class="score">${t.completion_rate}%</span>
  <span class="unit">完成度</span>
`;
// 可选：在悬浮提示或次要位置展示作业量
```

### 步骤3：调整CSS样式（可选）

**文件**: `assets/style.css`

如果需要调整展示样式，可能需要修改 `.top3 .top-list li` 相关样式，使完成度更突出。

## 验证要点

1. **有目标量的人员**：按完成度降序排列
2. **无目标量的人员**：按作业量降序排列，排在有目标量人员之后
3. **混合场景**：部分有目标量、部分无目标量，排序正确
4. **前端展示**：完成度百分比显示正确，作业量作为辅助信息

## 文件修改清单

| 文件 | 修改位置 | 修改内容 |
|------|----------|----------|
| `app.py` | 第2420-2507行 | 修改top_persons查询和排序逻辑 |
| `assets/app.js` | 第466行、第179-206行 | 修改数据映射和渲染逻辑 |

## 风险评估

- **低风险**：仅修改TOP 3展示逻辑，不影响其他功能
- **兼容性**：前端需要处理旧数据格式（无completion_rate字段）
- **性能**：在内存中排序，数据量小（仅统计制作角色），影响可忽略
