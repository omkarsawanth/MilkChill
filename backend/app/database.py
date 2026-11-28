from collections.abc import Generator
from urllib.parse import quote_plus

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def build_engine(database_url: str | None = None) -> Engine:
    settings = get_settings()
    url = database_url or settings.effective_database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(
        url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def ensure_mysql_database_exists(target_engine: Engine) -> None:
    """Create the configured MySQL database automatically if it does not exist yet."""
    if target_engine.dialect.name != "mysql":
        return
    settings = get_settings()
    if settings.database_url:
        return
    user = quote_plus(settings.mysql_user)
    password = quote_plus(settings.mysql_password)
    server_url = (
        f"mysql+pymysql://{user}:{password}@"
        f"{settings.mysql_host}:{settings.mysql_port}/?charset=utf8mb4"
    )
    bootstrap_engine = create_engine(server_url, pool_pre_ping=True)
    try:
        with bootstrap_engine.connect() as conn:
            conn.execute(
                text(
                    f"CREATE DATABASE IF NOT EXISTS `{settings.mysql_database}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            )
            conn.commit()
    finally:
        bootstrap_engine.dispose()


def init_db(target_engine: Engine = engine) -> None:
    from app import models  # noqa: F401

    ensure_mysql_database_exists(target_engine)
    Base.metadata.create_all(bind=target_engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
