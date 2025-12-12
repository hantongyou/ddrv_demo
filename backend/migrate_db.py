"""
数据库迁移脚本
用于添加 company_name 和 creator 字段到 documents 表
"""
import asyncio
import sys
from pathlib import Path

# 添加backend目录到路径
sys.path.insert(0, str(Path(__file__).parent))

from database import engine, DB_PATH
import aiosqlite
from sqlalchemy import text

async def migrate_database():
    """迁移数据库，添加缺失的列"""
    print("开始数据库迁移...")
    
    # 使用同步SQLite连接来检查列是否存在
    import sqlite3
    
    if not Path(DB_PATH).exists():
        print("数据库文件不存在，将在首次运行时自动创建")
        return
    
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    try:
        # 检查 documents 表的列
        cursor.execute("PRAGMA table_info(documents)")
        columns = [row[1] for row in cursor.fetchall()]
        
        print(f"当前 documents 表的列: {columns}")
        
        # 检查并添加 company_name 列
        if 'company_name' not in columns:
            print("添加 company_name 列...")
            cursor.execute("ALTER TABLE documents ADD COLUMN company_name VARCHAR(255)")
            conn.commit()
            print("✓ company_name 列已添加")
        else:
            print("✓ company_name 列已存在")
        
        # 检查并添加 creator 列
        if 'creator' not in columns:
            print("添加 creator 列...")
            cursor.execute("ALTER TABLE documents ADD COLUMN creator VARCHAR(50)")
            conn.commit()
            print("✓ creator 列已添加")
        else:
            print("✓ creator 列已存在")
        
        # 创建索引（如果不存在）
        try:
            cursor.execute("CREATE INDEX IF NOT EXISTS ix_documents_company_name ON documents(company_name)")
            cursor.execute("CREATE INDEX IF NOT EXISTS ix_documents_creator ON documents(creator)")
            conn.commit()
            print("✓ 索引已创建")
        except Exception as e:
            print(f"创建索引时出错（可能已存在）: {e}")
        
        print("数据库迁移完成！")
        
    except Exception as e:
        print(f"迁移过程中出错: {e}")
        conn.rollback()
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    asyncio.run(migrate_database())

