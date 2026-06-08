"""
IBKR Flex Web Service Client

Two-step flow:
  1. POST SendRequest  → returns a ReferenceCode
  2. Poll GetStatement → returns XML when ready (status 'Ready')

Docs: https://ibkr.info/article/2048
"""

from __future__ import annotations

import asyncio
import logging
from enum import Enum
from typing import Optional

import httpx
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from tenacity import (
    AsyncRetrying,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

class FlexConfig(BaseSettings):
    """Reads from .env — never commit real values."""

    model_config = SettingsConfigDict(
        env_prefix="IBKR_",
        env_file=".env",
        extra="ignore",
    )

    flex_token: SecretStr       # IBKR_FLEX_TOKEN
    flex_query_id: str          # IBKR_FLEX_QUERY_ID

    # Polling
    poll_max_attempts: int = 10
    poll_interval_seconds: float = 3.0

    # HTTP
    request_timeout_seconds: float = 30.0
    base_url: str = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService"


# ---------------------------------------------------------------------------
# Response status codes returned inside the Flex XML
# ---------------------------------------------------------------------------

class FlexStatus(str, Enum):
    SUCCESS = "0"
    ACCOUNT_NOT_FOUND = "1001"
    STATEMENT_NOT_FOUND = "1004"
    STATEMENT_NOT_READY = "1100"   # Keep polling
    ACCESS_DENIED = "1101"
    QUERY_NOT_FOUND = "1102"
    REQUEST_EXPIRED = "1103"


class FlexNotReadyError(Exception):
    """Raised when the statement is still being generated."""


class FlexAPIError(Exception):
    """Raised for terminal error codes from IBKR."""
    def __init__(self, status: str, message: str) -> None:
        self.status = status
        super().__init__(f"IBKR Flex error [{status}]: {message}")


# ---------------------------------------------------------------------------
# Client
# ---------------------------------------------------------------------------

class FlexClient:
    """
    Async IBKR Flex Web Service client.

    Usage:
        config = FlexConfig()
        async with FlexClient(config) as client:
            xml = await client.fetch_statement()
    """

    def __init__(self, config: Optional[FlexConfig] = None) -> None:
        self._config = config or FlexConfig()
        self._http: Optional[httpx.AsyncClient] = None
        self._base_url = self._config.base_url.rstrip("/")

    async def __aenter__(self) -> "FlexClient":
        self._http = httpx.AsyncClient(
            timeout=self._config.request_timeout_seconds,
            follow_redirects=True,
            headers={"User-Agent": "finance-monorepo/0.1"},
        )
        return self

    async def __aexit__(self, *_: object) -> None:
        if self._http:
            await self._http.aclose()

    # ------------------------------------------------------------------
    # Public
    # ------------------------------------------------------------------

    async def fetch_statement(self) -> str:
        """Full flow: request → poll → return raw XML string."""
        reference_code = await self._send_request()
        logger.info("Flex reference code: %s — polling for statement", reference_code)
        return await self._poll_for_statement(reference_code)

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------

    async def _send_request(self) -> str:
        """Step 1: Send the Flex query request, return reference code."""
        assert self._http is not None, "Use as async context manager"

        token = self._config.flex_token.get_secret_value()
        params = {"t": token, "q": self._config.flex_query_id, "v": "3"}

        async for attempt in AsyncRetrying(
            stop=stop_after_attempt(3),
            wait=wait_exponential(multiplier=1, min=2, max=10),
            retry=retry_if_exception_type(httpx.TransportError),
            reraise=True,
        ):
            with attempt:
                resp = await self._http.get(
                    f"{self._base_url}/SendRequest",
                    params=params,
                )
                resp.raise_for_status()

        reference_code = self._parse_reference_code(resp.text)
        return reference_code

    async def _poll_for_statement(self, reference_code: str) -> str:
        """Step 2: Poll until statement is ready, return raw XML."""
        assert self._http is not None

        token = self._config.flex_token.get_secret_value()
        params = {"q": reference_code, "t": token, "v": "3"}
        cfg = self._config

        for attempt in range(1, cfg.poll_max_attempts + 1):
            resp = await self._http.get(
                f"{self._base_url}/GetStatement",
                params=params,
            )
            resp.raise_for_status()
            xml_text = resp.text

            # If it starts with <FlexQueryResponse> it may be a status message
            if "<FlexQueryResponse" in xml_text and "<FlexStatement" not in xml_text:
                status, message = self._parse_status(xml_text)

                if status == FlexStatus.STATEMENT_NOT_READY:
                    logger.debug(
                        "Statement not ready (attempt %d/%d), waiting %.1fs…",
                        attempt, cfg.poll_max_attempts, cfg.poll_interval_seconds,
                    )
                    await asyncio.sleep(cfg.poll_interval_seconds)
                    continue

                raise FlexAPIError(status, message)

            # Got the full statement
            logger.info("Flex statement received (%d bytes)", len(xml_text))
            return xml_text

        raise TimeoutError(
            f"Flex statement not ready after {cfg.poll_max_attempts} attempts."
        )

    # ------------------------------------------------------------------
    # XML helpers (minimal — just enough to extract status fields)
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_reference_code(xml: str) -> str:
        import xml.etree.ElementTree as ET
        root = ET.fromstring(xml)

        status_el = root.find(".//Status")
        if status_el is not None and not FlexClient._is_success_status(status_el.text):
            msg_el = root.find(".//ErrorMessage")
            msg = msg_el.text if msg_el is not None else "unknown"
            raise FlexAPIError(status_el.text or "?", msg)

        ref_el = root.find(".//ReferenceCode")
        if ref_el is None or not ref_el.text:
            raise FlexAPIError("?", "No ReferenceCode in SendRequest response")
        return ref_el.text

    @staticmethod
    def _parse_status(xml: str) -> tuple[str, str]:
        import xml.etree.ElementTree as ET
        root = ET.fromstring(xml)
        status_el = root.find(".//Status")
        msg_el = root.find(".//ErrorMessage")
        status = status_el.text if status_el is not None else "?"
        msg = msg_el.text if msg_el is not None else ""
        return status, msg

    @staticmethod
    def _is_success_status(value: str | None) -> bool:
        if value is None:
            return False
        return value.strip().lower() in {FlexStatus.SUCCESS.value, "success"}
