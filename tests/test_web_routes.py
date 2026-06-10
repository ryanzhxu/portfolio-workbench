from __future__ import annotations

from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from api.main import app, get_cors_origins
import api.routers.dashboard as dashboard_router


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


def test_dashboard_overview_survives_provider_failures(monkeypatch) -> None:
    monkeypatch.setattr(dashboard_router, "fetch_quotes", AsyncMock(side_effect=RuntimeError("quotes down")))
    monkeypatch.setattr(dashboard_router, "fetch_news", AsyncMock(side_effect=RuntimeError("news down")))
    monkeypatch.setattr(dashboard_router, "build_trade_suggestions", AsyncMock(side_effect=RuntimeError("suggestions down")))

    client = TestClient(app)
    response = client.get("/dashboard/overview")

    assert response.status_code == 200
    payload = response.json()
    assert "summary" in payload
    assert "research" in payload
