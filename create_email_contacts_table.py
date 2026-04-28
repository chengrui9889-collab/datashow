from app import app, db
from models import EmailContact

with app.app_context():
    # 创建所有表
    db.create_all()
    print("数据库表已创建")
    
    # 检查email_contacts表是否存在
    inspector = db.inspect(db.engine)
    tables = inspector.get_table_names()
    if 'email_contacts' in tables:
        print("email_contacts表已创建")
        # 检查表结构
        columns = inspector.get_columns('email_contacts')
        print("表结构:")
        for col in columns:
            print(f"- {col['name']} ({col['type']})")
    else:
        print("email_contacts表不存在")