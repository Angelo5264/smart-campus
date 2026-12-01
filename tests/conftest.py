import os
from uuid import uuid4

import pytest
from sqlalchemy.schema import CreateSchema, DropSchema

from app import create_app
from app.models import Base


@pytest.fixture()
def app(tmp_path):
    # PostgreSQL integration uses an isolated schema, never drops application tables.
    url = os.getenv('TEST_DATABASE_URL', f'sqlite:///{tmp_path / "test.db"}')
    application = create_app({'TESTING': True, 'DATABASE_URL': url})
    engine = application.extensions['engine']
    if engine.dialect.name == 'postgresql':
        schema = f'test_{uuid4().hex}'
        with engine.begin() as conn:
            conn.execute(CreateSchema(schema))
        engine = engine.execution_options(schema_translate_map={None: schema})
        application.extensions['engine'] = engine
    else:
        schema = None
    try:
        Base.metadata.create_all(engine)
        yield application
    finally:
        try:
            Base.metadata.drop_all(engine)
            if schema:
                with engine.begin() as conn:
                    conn.execute(DropSchema(schema))
        finally:
            engine.dispose()


@pytest.fixture()
def client(app):
    return app.test_client()
