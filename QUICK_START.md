# 快速启动指南

## 🚀 最简单的方式（Windows）

双击运行 `start_all.bat`，会自动启动后端和前端服务。

## 📋 分步启动

### 1. 启动后端服务（必须）

打开第一个终端/命令提示符：

```bash
python app.py
```

看到以下输出说明启动成功：
```
 * Running on http://0.0.0.0:5000
```

### 2. 启动前端服务

打开第二个终端/命令提示符，在项目目录下运行：

```bash
python -m http.server 8000
```

看到以下输出说明启动成功：
```
Serving HTTP on 0.0.0.0 port 8000
```

### 3. 访问系统

在浏览器中打开：
- **管理界面**: http://localhost:8000/index.html
- **数据展示大屏**: http://localhost:8000/screen1.html

## ⚠️ 常见问题

### 问题1：访问 http://localhost:8000/index.html 显示"无法访问此网站"

**原因**: 前端HTTP服务器（8000端口）没有启动

**解决**: 
1. 检查是否在第二个终端运行了 `python -m http.server 8000`
2. 检查8000端口是否被占用
3. 尝试使用其他端口：`python -m http.server 8080`，然后访问 `http://localhost:8080/index.html`

### 问题2：页面加载但显示"加载失败"或网络错误

**原因**: 后端服务（5000端口）没有启动

**解决**:
1. 检查是否在第一个终端运行了 `python app.py`
2. 检查5000端口是否被占用
3. 打开浏览器开发者工具（F12），查看Console和Network标签的错误信息

### 问题3：端口被占用

**解决**:
- 修改后端端口：编辑 `app.py` 最后一行，改为 `app.run(debug=True, host='0.0.0.0', port=5001)`
- 修改前端端口：使用 `python -m http.server 8001`
- 修改前端API地址：编辑 `assets/admin.js`，将 `http://localhost:5000` 改为 `http://localhost:5001`

## 🔍 验证服务是否运行

### 检查后端服务

在浏览器访问：http://localhost:5000/health

应该看到：
```json
{"status": "ok", "message": "服务运行正常"}
```

### 检查前端服务

在浏览器访问：http://localhost:8000/

应该看到文件列表或目录索引。

## 📝 启动脚本说明

- `start.bat` - 仅启动后端服务
- `start_frontend.bat` - 仅启动前端服务
- `start_all.bat` - 同时启动前后端（推荐）

## 💡 提示

1. **必须同时运行两个服务**：后端（5000端口）和前端（8000端口）
2. **保持终端窗口打开**：关闭终端会停止对应的服务
3. **使用Ctrl+C停止服务**：在运行服务的终端中按Ctrl+C可以停止服务
4. **查看错误信息**：如果遇到问题，查看终端输出的错误信息

