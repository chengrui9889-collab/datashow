"""
应用配置文件
"""
import os
from pathlib import Path
 
# 简易 .env 加载：无需新增依赖
def _load_env(dotenv_path: Path):
    try:
        if dotenv_path.exists():
            with open(dotenv_path, 'r', encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith('#'):
                        continue
                    if '=' in line:
                        key, val = line.split('=', 1)
                        key = key.strip()
                        val = val.strip().strip('"').strip("'")
                        # 若环境变量未设置，则从 .env 写入
                        if key and (key not in os.environ):
                            os.environ[key] = val
    except Exception:
        pass

# 基础路径
BASE_DIR = Path(__file__).parent
_load_env(BASE_DIR / '.env')

class Config:
    """基础配置"""
    # 数据库配置
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL') or f'sqlite:///{BASE_DIR}/data.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ECHO = False  # 设置为True可查看SQL日志
    
    # 文件上传配置
    UPLOAD_FOLDER = BASE_DIR / 'uploads'
    MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16MB
    ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
    
    # CORS配置（前后端分离）
    CORS_ORIGINS = ['*']  # 生产环境应设置具体域名
    
    # 分页配置
    ITEMS_PER_PAGE = 20

    # 会话与认证配置
    SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-secret-key')
    ADMIN_USERNAME = os.environ.get('ADMIN_USERNAME', 'admin')
    ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'admin123')

    # 默认学校（匿名或未提供school参数时强制限定）
    # 可通过环境变量 DEFAULT_SCHOOL 覆盖
    DEFAULT_SCHOOL = os.environ.get('DEFAULT_SCHOOL', '山东外贸职业技术学院')

    SMTP_HOST = os.environ.get('SMTP_HOST', '')
    SMTP_PORT = int(os.environ.get('SMTP_PORT', '465') or '465')
    SMTP_USER = os.environ.get('SMTP_USER', '')
    SMTP_PASS = os.environ.get('SMTP_PASS', '')
    SMTP_USE_SSL = os.environ.get('SMTP_USE_SSL', 'true').lower() == 'true'
    SMTP_DEBUG = os.environ.get('SMTP_DEBUG', 'false').lower() == 'true'

