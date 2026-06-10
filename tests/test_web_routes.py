from __future__ import annotations

from fastapi.testclient import TestClient

from api.main import app, get_cors_origins


def test_live_route_is_served() -> None:
    client = TestClient(app)

    response = client.get("/app/live")

    assert response.status_code == 200
    assert "Portfolio Dashboard" in response.text or "Dashboard" in response.text


def test_cors_allows_configured_public_origin() -> None:
    expected_origin = "https://portfolio-workbench-v2.onrender.com"
    origins = get_cors_origins(f"{expected_origin},https://second.example.com")

    assert expected_origin in origins
    assert "http://localhost:3000" in origins
    assert "http://127.0.0.1:5173" in origins


def test_health_endpoint_handles_cors_preflight_for_local_frontend() -> None:
    client = TestClient(app)
    response = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
