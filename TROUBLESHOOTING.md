# 故障排查指南

## 常见问题

### 1. "Not Found" 错误

#### 问题描述
访问URL时出现 "The requested URL was not found on the server" 错误。

#### 可能原因和解决方案

**原因1：访问了不存在的路由**
- 确保访问的是正确的API路径
- 所有API路径都以 `/api/` 开头

**解决方案：**
- 访问根路径 `http://localhost:5000/` 查看可用端点
- 访问健康检查 `http://localhost:5000/health` 确认服务运行正常

**原因2：后端服务未启动**
- 检查Flask服务是否正在运行

**解决方案：**
```bash
# 启动后端服务
python app.py

# 应该看到类似输出：
# * Running on http://0.0.0.0:5000
```

**原因3：端口冲突**
- 5000端口可能被其他程序占用

**解决方案：**
```python
# 修改 app.py 最后一行，使用其他端口
app.run(debug=True, host='0.0.0.0', port=5001)
```

**原因4：前端访问后端API时路径错误**
- 检查前端代码中的axios配置

**解决方案：**
- 打开浏览器开发者工具（F12）
- 查看Network标签，检查请求的URL是否正确
- 确保请求发送到 `http://localhost:5000/api/...`

### 2. CORS 错误

#### 问题描述
浏览器控制台出现 "CORS policy" 相关错误。

#### 解决方案
- 确保后端服务已启动
- 如果直接打开HTML文件（file://协议），前端会自动使用 `http://localhost:5000` 作为API地址
- 建议使用HTTP服务器访问前端页面：
  ```bash
  python -m http.server 8000
  ```
  然后访问 `http://localhost:8000/index.html`

### 3. 数据库错误

#### 问题描述
出现数据库相关错误。

#### 解决方案
```bash
# 重新初始化数据库
python init.py

# 或手动删除数据库文件后重启服务
# 数据库文件：data.db
```

### 4. 文件上传失败

#### 问题描述
上传头像或导入文件时失败。

#### 解决方案
- 确保 `uploads/` 目录存在且有写入权限
- 检查文件大小是否超过限制（默认16MB）
- 检查文件格式是否支持（图片：png, jpg, jpeg, gif, webp）

### 5. 批量导入失败

#### 问题描述
Excel/CSV文件导入时出错。

#### 解决方案
- 检查文件格式是否正确
- 确保包含必需的列：日期、姓名、项目、目标作业量、实际作业量
- 检查日期格式是否为 YYYY-MM-DD
- 确保姓名在人员表中已存在
- 查看导入结果中的错误信息

## 测试API

### 使用curl测试

```bash
# 测试根路由
curl http://localhost:5000/

# 测试健康检查
curl http://localhost:5000/health

# 测试获取小组列表
curl http://localhost:5000/api/groups

# 测试获取人员列表
curl http://localhost:5000/api/persons
```

### 使用浏览器测试

1. 访问 `http://localhost:5000/` - 应该看到API信息JSON
2. 访问 `http://localhost:5000/health` - 应该看到健康状态
3. 访问 `http://localhost:5000/api/groups` - 应该看到小组列表（可能为空数组）

## 调试技巧

### 1. 查看后端日志
Flask在debug模式下会显示详细的错误信息，检查控制台输出。

### 2. 使用浏览器开发者工具
- 打开F12开发者工具
- 查看Console标签的错误信息
- 查看Network标签的请求和响应

### 3. 检查数据库
```bash
# 使用SQLite命令行工具
sqlite3 data.db

# 查看表
.tables

# 查看小组数据
SELECT * FROM groups;

# 退出
.quit
```

### 4. 启用SQL日志
在 `config.py` 中设置：
```python
SQLALCHEMY_ECHO = True  # 查看所有SQL查询
```

## 常见错误代码

- **404 Not Found**: 路由不存在，检查URL路径
- **400 Bad Request**: 请求参数错误，检查请求体格式
- **500 Internal Server Error**: 服务器内部错误，查看后端日志
- **CORS Error**: 跨域问题，检查CORS配置

## 获取帮助

如果问题仍未解决：
1. 检查后端服务是否正常运行
2. 查看浏览器控制台的错误信息
3. 查看后端服务的控制台输出
4. 确认所有依赖已正确安装：`pip install -r requirements.txt`

