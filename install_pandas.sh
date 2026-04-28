#!/bin/bash

echo "===================================="
echo "  pandas 安装辅助脚本"
echo "===================================="
echo ""

echo "[1/4] 升级pip..."
python3 -m pip install --upgrade pip setuptools wheel
if [ $? -ne 0 ]; then
    echo "❌ pip升级失败"
    exit 1
fi
echo "✓ pip升级成功"

echo ""
echo "[2/4] 安装其他依赖..."
pip3 install Flask==2.3.3 Flask-SQLAlchemy==3.0.5 Flask-CORS==4.0.0 openpyxl Werkzeug==2.3.7
if [ $? -ne 0 ]; then
    echo "❌ 其他依赖安装失败"
    exit 1
fi
echo "✓ 其他依赖安装成功"

echo ""
echo "[3/4] 尝试使用国内镜像安装pandas..."
pip3 install pandas -i https://pypi.tuna.tsinghua.edu.cn/simple
if [ $? -ne 0 ]; then
    echo ""
    echo "⚠️  使用镜像源失败，尝试官方源..."
    pip3 install pandas
    if [ $? -ne 0 ]; then
        echo ""
        echo "❌ pandas安装失败"
        echo ""
        echo "建议："
        echo "1. 检查网络连接"
        echo "2. 使用sudo权限运行"
        echo "3. 或使用conda安装：conda install pandas"
        exit 1
    fi
fi
echo "✓ pandas安装成功"

echo ""
echo "[4/4] 验证安装..."
python3 -c "import pandas; print('pandas版本:', pandas.__version__)"
if [ $? -ne 0 ]; then
    echo "❌ pandas验证失败"
    exit 1
fi

echo ""
echo "===================================="
echo "  安装完成！"
echo "===================================="
echo ""

