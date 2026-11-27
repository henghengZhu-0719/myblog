import os

_db_host = os.getenv("DB_HOST")
if os.getenv("DATABASE_URL"):
    sqlalchemy_database_url = os.getenv("DATABASE_URL")
elif _db_host:
    sqlalchemy_database_url = (
        f"mysql+pymysql://"
        f"{os.getenv('DB_USER', 'root')}:"
        f"{os.getenv('DB_PASSWORD', '020110')}@"
        f"{_db_host}:"
        f"{os.getenv('DB_PORT', '3306')}/"
        f"{os.getenv('DB_NAME', 'myapp')}"
    )
else:
    sqlalchemy_database_url = "sqlite:///./local_dev.db?check_same_thread=false"

default_avatar_url = "https://www.baidu.com/img/PCtm_d9c8750bed0b3c7d089fa7d55720d6cf.png"

# 密钥
secret_key = "zyq020110"
algorithm = "HS256"
