import sqlite3
from pathlib import Path
from app import app, db
from models import EmailContact

# 使用SQLAlchemy检查表
with app.app_context():
    inspector = db.inspect(db.engine)
    tables = inspector.get_table_names()
    print("数据库中的表:")
    for table in tables:
        print(f"- {table}")
    
    # 检查是否有email_contacts表
    if 'email_contacts' in tables:
        print("\nemail_contacts表结构:")
        columns = inspector.get_columns('email_contacts')
        for col in columns:
            print(f"- {col['name']} ({col['type']})")
    else:
        print("\nemail_contacts表不存在")