from __future__ import annotations

from fastapi.testclient import TestClient

from api.main import app


def test_live_route_is_served() -> None:
    client = TestClient(app)

    response = client.get("/app/live")

    assert response.status_code == 200
    assert "Portfolio Dashboard" in response.text or "Dashboard" in response.text
