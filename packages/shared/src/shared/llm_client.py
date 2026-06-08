from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import httpx
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class LLMConfig(BaseSettings):
    """Generic model provider config.

    Supported providers:
    - disabled: deterministic local fallback only
    - anthropic: Anthropic Messages API
    - openai: OpenAI-compatible chat completions API
    - openai_compatible: any service exposing /chat/completions
    """

    model_config = SettingsConfigDict(env_prefix="AI_", env_file=".env", extra="ignore")

    provider: str = "disabled"
    api_key: SecretStr | None = None
    model: str = "claude-3-5-sonnet-latest"
    base_url: str | None = None
    timeout_seconds: float = 30.0
    max_tokens: int = 1200


@dataclass(frozen=True)
class LLMResult:
    provider: str
    model: str
    content: str
    usage: dict[str, Any]


class LLMClient:
    """Small provider-neutral wrapper for JSON-oriented prompts."""

    def __init__(self, config: LLMConfig | None = None) -> None:
        self.config = config or LLMConfig()

    @property
    def is_configured(self) -> bool:
        return self.config.provider.lower() != "disabled" and self.config.api_key is not None

    async def complete(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
    ) -> LLMResult:
        provider = self.config.provider.lower()
        if provider == "disabled" or self.config.api_key is None:
            raise RuntimeError("No AI provider configured. Set AI_PROVIDER and AI_API_KEY.")
        if provider == "anthropic":
            return await self._complete_anthropic(system_prompt, user_prompt, temperature)
        if provider in {"openai", "openai_compatible"}:
            return await self._complete_openai_compatible(
                system_prompt, user_prompt, temperature
            )
        raise ValueError(f"Unsupported AI provider: {self.config.provider}")

    async def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
    ) -> dict[str, Any]:
        result = await self.complete(
            system_prompt=system_prompt,
            user_prompt=(
                f"{user_prompt}\n\nReturn only valid JSON. Do not include markdown."
            ),
            temperature=temperature,
        )
        return _loads_json_object(result.content)

    async def _complete_anthropic(
        self, system_prompt: str, user_prompt: str, temperature: float
    ) -> LLMResult:
        api_key = self.config.api_key
        assert api_key is not None
        url = (self.config.base_url or "https://api.anthropic.com").rstrip("/")
        payload = {
            "model": self.config.model,
            "max_tokens": self.config.max_tokens,
            "temperature": temperature,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        headers = {
            "x-api-key": api_key.get_secret_value(),
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
            resp = await client.post(f"{url}/v1/messages", json=payload, headers=headers)
            resp.raise_for_status()
        data = resp.json()
        content = "".join(
            block.get("text", "") for block in data.get("content", [])
            if block.get("type") == "text"
        )
        return LLMResult(
            provider="anthropic",
            model=data.get("model", self.config.model),
            content=content,
            usage=data.get("usage", {}),
        )

    async def _complete_openai_compatible(
        self, system_prompt: str, user_prompt: str, temperature: float
    ) -> LLMResult:
        api_key = self.config.api_key
        assert api_key is not None
        url = (self.config.base_url or "https://api.openai.com/v1").rstrip("/")
        payload = {
            "model": self.config.model,
            "temperature": temperature,
            "max_tokens": self.config.max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {
            "authorization": f"Bearer {api_key.get_secret_value()}",
            "content-type": "application/json",
        }
        async with httpx.AsyncClient(timeout=self.config.timeout_seconds) as client:
            resp = await client.post(f"{url}/chat/completions", json=payload, headers=headers)
            resp.raise_for_status()
        data = resp.json()
        content = data["choices"][0]["message"]["content"]
        return LLMResult(
            provider=self.config.provider,
            model=data.get("model", self.config.model),
            content=content,
            usage=data.get("usage", {}),
        )


def _loads_json_object(text: str) -> dict[str, Any]:
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise
        parsed = json.loads(text[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError("Expected a JSON object from model")
    return parsed
