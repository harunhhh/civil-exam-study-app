"""表示名は既存users.nameから取得し、追加の入力・DB変更を要求しない。"""

import pytest
from conftest import login_as
from sqlalchemy.orm import Session

from app.models import User


@pytest.mark.parametrize('name', ['山田 太郎', 'Alice', '', '👩‍💻太郎'])
def test_login_and_me_return_stored_name_without_extra_input(database_api, name):
    client, engine = database_api
    with Session(engine) as db:
        db.get(User, 2).name = name
        db.commit()
    response = login_as(client, 'learner')
    assert response.json()['name'] == name
    assert client.get('/api/auth/me').json()['name'] == name
    assert set(response.json()) == {'id', 'email', 'role', 'name'}


def test_admin_registration_name_is_used_on_first_login(database_api):
    client, _ = database_api
    login_as(client)
    added = client.post('/api/admin/users', json={
        'email': 'initial@example.com', 'name': '山田 花子',
        'password': 'sample-pass!', 'role': 'learner',
    }, headers={'Origin': 'http://testserver'})
    assert added.status_code == 201, added.text
    client.post('/api/auth/logout', headers={'Origin': 'http://testserver'})
    response = client.post('/api/auth/login', json={
        'email': 'initial@example.com', 'password': 'sample-pass!',
    }, headers={'Origin': 'http://testserver'})
    assert response.status_code == 200, response.text
    assert response.json()['name'] == '山田 花子'
