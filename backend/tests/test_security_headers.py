from fastapi.testclient import TestClient

from app.main import create_app


def test_untrusted_text_stays_json_with_browser_protection():
    app = create_app()
    payload = '<script>alert("dummy")</script><img src=x onerror=alert(1)>'

    @app.get("/api/test-only-untrusted-text")
    def untrusted_text():
        return {"text": payload}

    with TestClient(app) as client:
        response = client.get("/api/test-only-untrusted-text")
    assert response.json()["text"] == payload
    assert response.headers["content-type"].startswith("application/json")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "default-src 'none'" in response.headers["content-security-policy"]


def test_security_headers_on_authentication_and_validation_errors():
    with TestClient(create_app()) as client:
        responses = [
            client.get("/api/auth/me"),
            client.post("/api/auth/login", json={}, headers={"Origin": "http://testserver"}),
            client.get("/api/does-not-exist"),
        ]
    assert [response.status_code for response in responses] == [401, 422, 404]
    for response in responses:
        assert response.headers["x-content-type-options"] == "nosniff"
        assert "frame-ancestors 'none'" in response.headers["content-security-policy"]


def test_docs_html_keeps_required_scripts_available():
    with TestClient(create_app()) as client:
        response = client.get("/docs")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "content-security-policy" not in response.headers
    assert response.headers["x-frame-options"] == "DENY"
