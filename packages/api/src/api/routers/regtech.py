from __future__ import annotations

from fastapi import APIRouter

from shared.regtech import EntityScreenRequest, EntityScreenResult, screen_entity

router = APIRouter()


@router.post("/screen", response_model=EntityScreenResult)
def screen(request: EntityScreenRequest) -> EntityScreenResult:
    return screen_entity(request)
