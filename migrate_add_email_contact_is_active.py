#!/usr/bin/env python3
"""
数据库迁移脚本：为email_contacts表添加is_active字段
执行方法：python migrate_add_email_contact_is_active.py
"""

import sqlite3
import sys
from pathlib import Path

def migrate_database():
    """执行数据库迁移"""
    db_path = Path(__file__).parent / "app.db"
    
    if not db_path.exists():
        print(f"错误：数据库文件 {db_path} 不存在")
        return False
    
    try:
        conn = sqlite3.connect(str(db_path))
        cursor = conn.cursor()
        
        # 检查is_active字段是否已存在
        cursor.execute("PRAGMA table_info(email_contacts)")
        columns = [column[1] for column in cursor.fetchall()]
        
        if 'is_active' in columns:
            print("is_active字段已存在，无需迁移")
            return True
        
        # 添加is_active字段
        print("正在添加is_active字段...")
        cursor.execute("""
            ALTER TABLE email_contacts 
            ADD COLUMN is_active BOOLEAN DEFAULT 1 NOT NULL
        """)
        
        # 创建索引以提高查询性能
        print("正在创建索引...")
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_email_contacts_is_active 
            ON email_contacts(is_active)
        """)
        
        # 提交更改
        conn.commit()
        print("迁移完成！")
        return True
        
    except sqlite3.Error as e:
        print(f"数据库错误：{e}")
        return False
    finally:
        if conn:
            conn.close()

if __name__ == "__main__":
    print("开始执行数据库迁移...")
    success = migrate_database()
    sys.exit(0 if success else 1)