# 数据管理系统

基于Python Flask和Vue.js的完整数据管理系统，支持作业数据、小组信息和人员信息的管理。

## 功能特性

### 1. 作业数据管理模块
- ✅ 完整的CRUD操作（创建、读取、更新、删除）
- ✅ 批量导入功能（支持Excel/CSV格式）
- ✅ 批量删除功能（支持多选）
- ✅ 数据筛选和分页查询
- ✅ 数据关联（自动关联小组和人员）

### 2. 小组信息管理模块
- ✅ 创建新小组（自动生成唯一编号）
- ✅ 编辑小组信息（名称、口号、头像）
- ✅ 删除小组（自动处理关联数据）
- ✅ 图片上传功能

### 3. 人员信息管理模块
- ✅ 添加新成员（自动生成唯一编号）
- ✅ 编辑成员信息
- ✅ 设置在职状态（激活/离职）
- ✅ 记录进入和退出日期
- ✅ 图片上传功能

### 4. 系统特性
- ✅ RESTful API设计
- ✅ 前后端分离架构
- ✅ 数据完整性校验
- ✅ 外键关联和级联删除
- ✅ 响应式设计
- ✅ 实时数据同步

## 技术栈

### 后端
- **框架**: Flask 2.3.3
- **ORM**: SQLAlchemy
- **数据库**: SQLite（可切换为MySQL/PostgreSQL）
- **文件处理**: pandas, openpyxl

### 前端
- **框架**: Vue.js 3
- **HTTP客户端**: Axios
- **样式**: 自定义CSS（与展示大屏风格协调）

## 项目结构

```
数据展示/
├── app.py                 # Flask主应用和API接口
├── models.py              # 数据库模型定义
├── config.py              # 配置文件
├── requirements.txt       # Python依赖
├── index.html             # 管理界面主页面
├── screen1.html           # 数据展示大屏
├── assets/
│   ├── style.css          # 展示大屏样式
│   ├── admin.css          # 管理界面样式
│   ├── admin.js           # Vue管理应用
│   └── app.js             # 展示大屏脚本
├── uploads/               # 上传文件目录
│   ├── avatars/           # 人员头像
│   └── group_avatars/     # 小组头像
└── data.db                # SQLite数据库（自动生成）
```

## 快速开始

### 方式一：一键启动（推荐，Windows）

同时启动后端和前端服务：
```bash
start_all.bat
```

### 方式二：分别启动

**步骤1：启动后端服务**

**Windows:**
```bash
start.bat
# 或
python app.py
```

**步骤2：启动前端服务（新开一个终端）**

**Windows:**
```bash
start_frontend.bat
# 或
python -m http.server 8000
```

### 方式三：详细步骤（首次使用）

#### 1. 安装Python依赖

**方式A：使用安装脚本（推荐，Windows）**

```bash
# 如果已有虚拟环境，直接安装依赖
install_deps.bat

# 如果需要创建虚拟环境并安装依赖
setup_venv.bat
```

**方式B：手动安装**

```bash
# 如果使用虚拟环境，先激活
# Windows:
.venv\Scripts\activate

# 然后安装依赖（推荐使用国内镜像源）
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

# 或使用官方源
pip install -r requirements.txt
```

> **注意**: 
> - 如果遇到pandas安装问题（特别是Windows系统），请查看 [INSTALL.md](INSTALL.md) 获取详细解决方案，或运行 `install_pandas.bat`（Windows）脚本。
> - 如果使用虚拟环境，**必须**先激活虚拟环境再安装依赖。

#### 2. 初始化系统（可选）

```bash
python init.py
```

这将创建必要的目录结构和数据库表。

#### 3. 启动后端服务

```bash
python app.py
```

后端服务将在 `http://localhost:5000` 启动。

#### 4. 启动前端服务

**方式A：使用启动脚本（推荐）**

**Windows:**
```bash
start_frontend.bat
```

**方式B：手动启动**
```bash
# Python 3
python -m http.server 8000

# 或使用其他静态文件服务器
```

**方式C：一键启动前后端（Windows）**
```bash
start_all.bat
```
这会同时启动后端（5000端口）和前端（8000端口）服务。

#### 5. 访问系统

- **管理界面**: `http://localhost:8000/index.html`
- **数据展示大屏**: `http://localhost:8000/screen1.html`

> **重要**: 
> - 必须先启动后端服务（5000端口），前端才能正常工作
> - 如果直接打开HTML文件（file://协议），前端会自动连接到 `http://localhost:5000`
> - 建议使用HTTP服务器访问，避免CORS问题

## API接口文档

### 小组管理

- `GET /api/groups` - 获取所有小组
- `GET /api/groups/<id>` - 获取单个小组
- `POST /api/groups` - 创建小组
- `PUT /api/groups/<id>` - 更新小组
- `DELETE /api/groups/<id>` - 删除小组

### 人员管理

- `GET /api/persons` - 获取人员列表（支持分页和筛选）
  - 查询参数: `page`, `per_page`, `is_active`, `group_id`, `search`
- `GET /api/persons/<id>` - 获取单个人员
- `POST /api/persons` - 添加人员
- `PUT /api/persons/<id>` - 更新人员
- `DELETE /api/persons/<id>` - 删除人员

### 作业记录管理

- `GET /api/work-records` - 获取作业记录列表（支持分页和筛选）
  - 查询参数: `page`, `per_page`, `person_id`, `group_id`, `start_date`, `end_date`
- `GET /api/work-records/<id>` - 获取单个记录
- `POST /api/work-records` - 添加记录
- `PUT /api/work-records/<id>` - 更新记录
- `DELETE /api/work-records/<id>` - 删除记录
- `POST /api/work-records/batch-delete` - 批量删除
  - 请求体: `{ "ids": [1, 2, 3] }`
- `POST /api/work-records/batch-import` - 批量导入
  - 请求体: FormData，文件字段名为 `file`

### 数据统计

- `GET /api/statistics/dashboard` - 获取大屏统计数据
  - 查询参数: `start_date`, `end_date`, `school`
  - 说明:
    - 若提供 `school`，统计结果将同时按 `Person.school` 与 `Group.school` 进行过滤。
    - 未登录或管理员账号也可通过 `school` 参数强制限定学校范围。
    - 未提供 `school` 时，系统将回退到会话中的用户学校；若仍为空，则使用配置项 `DEFAULT_SCHOOL` 强制限定，避免全局统计。

### 配置项

- `DEFAULT_SCHOOL`：匿名访问或未提供 `school` 时的默认学校，用于强制限定统计范围。
  - 环境变量：`DEFAULT_SCHOOL`（可选）
  - 默认值：`山东外贸职业技术学院`

## 批量导入格式

批量导入作业记录时，Excel/CSV文件需包含以下列：

**必需列：**
- `日期` - 格式：YYYY-MM-DD
- `姓名` - 必须存在于人员表中
- `项目` - 项目名称
- `目标作业量` - 数字
- `实际作业量` - 数字

**可选列：**
- `角色` - 角色名称
- `作业时长` - 数字（小时）
- `积分` - 数字

## 数据库设计

### groups（小组表）
- `id` - 主键，自动递增
- `name` - 小组名称（唯一）
- `slogan` - 小组口号
- `avatar` - 头像路径
- `created_at` - 创建时间
- `updated_at` - 更新时间

### persons（人员表）
- `id` - 主键，自动递增
- `name` - 姓名
- `group_id` - 外键，关联groups表
- `is_active` - 在职状态（布尔值）
- `entry_date` - 进入日期
- `exit_date` - 退出日期（可为空）
- `avatar` - 头像路径
- `created_at` - 创建时间
- `updated_at` - 更新时间

### work_records（作业记录表）
- `id` - 主键，自动递增
- `date` - 日期
- `person_id` - 外键，关联persons表
- `group_id` - 外键，关联groups表
- `project` - 项目名称
- `role` - 角色
- `target_amount` - 目标作业量
- `actual_amount` - 实际作业量
- `work_duration` - 作业时长（小时）
- `points` - 积分
- `created_at` - 创建时间
- `updated_at` - 更新时间

## 注意事项

1. **文件上传**: 上传的头像文件保存在 `uploads/` 目录下，确保该目录有写入权限。

2. **数据库**: 默认使用SQLite，生产环境建议使用MySQL或PostgreSQL。修改 `config.py` 中的 `SQLALCHEMY_DATABASE_URI` 即可切换数据库。

3. **CORS**: 当前配置允许所有来源访问API，生产环境应设置具体的允许域名。

4. **数据关联**: 
   - 删除小组时，关联的人员的 `group_id` 会被设置为 NULL
   - 删除人员时，关联的作业记录会被级联删除

5. **批量导入**: 导入时会自动根据姓名查找人员，如果人员不存在会跳过该行并记录错误。

## 开发说明

### 添加新功能

1. 在 `models.py` 中定义数据模型
2. 在 `app.py` 中添加API路由
3. 在 `assets/admin.js` 中添加前端逻辑
4. 在 `assets/admin.css` 中添加样式

### 调试

- 后端日志：设置 `SQLALCHEMY_ECHO = True` 可查看SQL查询
- 前端调试：使用浏览器开发者工具查看网络请求和Vue组件状态

## 许可证

MIT License

## 作者

数据管理系统开发团队

