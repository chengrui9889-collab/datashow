"""
初始化脚本
创建必要的目录结构和数据库表
"""
from pathlib import Path
from app import app, db, init_db

def setup_directories():
    """创建必要的目录"""
    uploads_dir = Path('uploads')
    uploads_dir.mkdir(exist_ok=True)
    (uploads_dir / 'avatars').mkdir(exist_ok=True)
    (uploads_dir / 'group_avatars').mkdir(exist_ok=True)
    print("✓ 目录结构已创建")

def setup_database():
    """初始化数据库"""
    with app.app_context():
        db.create_all()
        print("✓ 数据库表已创建")

if __name__ == '__main__':
    print("正在初始化系统...")
    setup_directories()
    setup_database()
    print("\n初始化完成！")
    print("\n启动服务：")
    print("  python app.py")
    print("\n访问管理界面：")
    print("  http://localhost:1111/index.html")
    print("\n访问数据展示大屏：")
    print("  http://localhost:1111/screen1.html")

