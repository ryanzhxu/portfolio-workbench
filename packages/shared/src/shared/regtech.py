from __future__ import annotations

from difflib import SequenceMatcher
from typing import Any

from pydantic import BaseModel


class EntityScreenRequest(BaseModel):
    entity_name: str
    jurisdiction: str | None = None
    identifiers: dict[str, str] = {}


class EntityMatch(BaseModel):
    name: str
    list_name: str
    score: float
    reason: str


class EntityScreenResult(BaseModel):
    entity_name: str
    risk_score: int
    risk_level: str
    matches: list[EntityMatch]
    checks: list[str]
    recommended_next_steps: list[str]
    source: str = "local_demo_rules"


DEMO_WATCHLIST: list[dict[str, Any]] = [
    {
        "name": "Northstar Maritime Holdings",
        "list_name": "Demo Enhanced Due Diligence",
        "keywords": ["maritime", "shipping", "vessel"],
    },
    {
        "name": "Aurelius Capital Export",
        "list_name": "Demo Sanctions Screening",
        "keywords": ["export", "dual use"],
    },
    {
        "name": "Pacific Bridge Commodities",
        "list_name": "Demo Adverse Media",
        "keywords": ["commodities", "broker"],
    },
]

HIGHER_RISK_JURISDICTIONS = {"IR", "KP", "SY", "RU", "BY", "MM"}


def screen_entity(request: EntityScreenRequest) -> EntityScreenResult:
    name = request.entity_name.strip()
    matches = _match_watchlist(name)
    checks: list[str] = []
    risk_score = 10

    if matches:
        best = max(match.score for match in matches)
        risk_score += int(best * 65)
        checks.append("Potential watchlist name match found")
    else:
        checks.append("No local demo watchlist match above threshold")

    jurisdiction = (request.jurisdiction or "").upper()
    if jurisdiction in HIGHER_RISK_JURISDICTIONS:
        risk_score += 25
        checks.append("Jurisdiction requires enhanced due diligence")
    elif jurisdiction:
        checks.append("Jurisdiction captured for audit trail")

    if request.identifiers:
        checks.append("Identifiers provided for future registry/API matching")
    else:
        checks.append("No external identifiers provided")

    risk_score = min(risk_score, 100)
    risk_level = "low"
    if risk_score >= 70:
        risk_level = "high"
    elif risk_score >= 40:
        risk_level = "medium"

    next_steps = ["Record screening result and reviewer decision"]
    if risk_level != "low":
        next_steps.insert(0, "Run independent sanctions and adverse-media verification")
    if not request.identifiers:
        next_steps.append("Add registration number or LEI before final approval")

    return EntityScreenResult(
        entity_name=name,
        risk_score=risk_score,
        risk_level=risk_level,
        matches=matches,
        checks=checks,
        recommended_next_steps=next_steps,
    )


def _match_watchlist(entity_name: str) -> list[EntityMatch]:
    normalized = entity_name.lower()
    matches: list[EntityMatch] = []
    for item in DEMO_WATCHLIST:
        candidate = item["name"].lower()
        score = SequenceMatcher(None, normalized, candidate).ratio()
        keyword_hits = [
            keyword for keyword in item["keywords"] if keyword in normalized
        ]
        if keyword_hits:
            score = max(score, 0.72)
        if score >= 0.62:
            reason = "Name similarity"
            if keyword_hits:
                reason = f"Keyword overlap: {', '.join(keyword_hits)}"
            matches.append(
                EntityMatch(
                    name=item["name"],
                    list_name=item["list_name"],
                    score=round(score, 3),
                    reason=reason,
                )
            )
    return sorted(matches, key=lambda match: match.score, reverse=True)
