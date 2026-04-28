# 安装指南

## Windows 安装问题解决

### 问题：pandas 安装失败（UnicodeDecodeError）

这是Windows上常见的问题，通常由以下原因引起：
1. 路径中包含中文字符
2. 需要从源码编译但缺少编译工具
3. pandas版本过旧

### 解决方案

#### 方案1：使用预编译的wheel包（推荐）

```bash
# 升级pip和构建工具
python -m pip install --upgrade pip setuptools wheel

# 使用国内镜像源安装（更快且通常有预编译包）
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

#### 方案2：单独安装pandas

```bash
# 先安装其他依赖
pip install Flask==2.3.3 Flask-SQLAlchemy==3.0.5 Flask-CORS==4.0.0 openpyxl Werkzeug

# 然后单独安装pandas（使用预编译包）
pip install pandas -i https://pypi.tuna.tsinghua.edu.cn/simple

# 或者指定版本
pip install "pandas>=2.0.0" -i https://pypi.tuna.tsinghua.edu.cn/simple
```

#### 方案3：使用conda（如果已安装Anaconda/Miniconda）

```bash
conda install pandas openpyxl
pip install Flask Flask-SQLAlchemy Flask-CORS Werkzeug
```

#### 方案4：如果不需要批量导入功能

如果暂时不需要Excel/CSV批量导入功能，可以修改代码移除pandas依赖：

1. 注释掉 `app.py` 中的 pandas 导入
2. 暂时禁用批量导入功能

### 验证安装

```bash
python -c "import pandas; print(pandas.__version__)"
```

如果成功输出版本号，说明安装成功。

## 完整安装步骤

### 1. 确保Python版本

```bash
python --version
# 需要 Python 3.7 或更高版本
```

### 2. 安装依赖

```bash
# 方法A：使用国内镜像（推荐，速度快）
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

# 方法B：使用官方源
pip install -r requirements.txt

# 方法C：逐个安装（如果批量安装失败）
pip install Flask==2.3.3
pip install Flask-SQLAlchemy==3.0.5
pip install Flask-CORS==4.0.0
pip install openpyxl
pip install pandas
pip install Werkzeug==2.3.7
```

### 3. 验证所有依赖

```bash
python -c "import flask, flask_sqlalchemy, flask_cors, pandas, openpyxl; print('所有依赖安装成功！')"
```

### 4. 初始化系统

```bash
python init.py
```

### 5. 启动服务

```bash
python app.py
```

## 常见问题

### Q: 提示 "pip不是内部或外部命令"
A: 需要将Python添加到系统PATH，或使用 `python -m pip` 代替 `pip`

### Q: 安装速度很慢
A: 使用国内镜像源：
```bash
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

### Q: 权限错误
A: 使用管理员权限运行命令提示符，或使用 `--user` 参数：
```bash
pip install -r requirements.txt --user
```

### Q: 仍然无法安装pandas
A: 可以尝试：
1. 使用conda安装pandas
2. 或者暂时不使用批量导入功能（可以手动添加数据）

## 最小化安装（不包含批量导入）

如果pandas安装一直失败，可以创建一个简化版的requirements文件：

```bash
# 创建 requirements-minimal.txt
echo Flask==2.3.3 > requirements-minimal.txt
echo Flask-SQLAlchemy==3.0.5 >> requirements-minimal.txt
echo Flask-CORS==4.0.0 >> requirements-minimal.txt
echo Werkzeug==2.3.7 >> requirements-minimal.txt

# 安装最小依赖
pip install -r requirements-minimal.txt
```

注意：使用最小化安装后，批量导入Excel/CSV功能将不可用，但其他所有功能正常。

