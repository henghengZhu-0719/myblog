import os

from config import sqlalchemy_database_url
from database import engine, Base
from models import User, Article, Tag


def create_database():
    if sqlalchemy_database_url.startswith("sqlite"):
        print("✅ Using local SQLite database")
        return

    import pymysql

    db_host = os.getenv("DB_HOST", "localhost")
    db_port = int(os.getenv("DB_PORT", "3306"))
    db_user = os.getenv("DB_USER", "root")
    db_password = os.getenv("DB_PASSWORD", "020110")
    db_name = os.getenv("DB_NAME", "myapp")

    conn = pymysql.connect(
        host=db_host,
        port=db_port,
        user=db_user,
        password=db_password,
    )
    conn.cursor().execute(f"CREATE DATABASE IF NOT EXISTS {db_name}")
    conn.close()
    print("✅ Database ensured")

def create_tables():
    Base.metadata.create_all(bind=engine)
    print("✅ Tables created")

def init_db():
    create_database()
    create_tables()

if __name__ == "__main__":
    init_db()
