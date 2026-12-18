"""HTTP client for Spare Setu Better Auth and /v1/* REST endpoints."""

from __future__ import annotations

import logging
from typing import Any
import uuid

import requests
from requests.cookies import create_cookie

logger = logging.getLogger("databridge.api_client")


class ApiError(Exception):
    """Structured error returned by the Spare Setu API or Better Auth."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        details: Any = None,
        retry_after_sec: int | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details
        self.retry_after_sec = retry_after_sec


class ApiConnectionError(ApiError):
    """Raised when the Spare Setu server is unreachable or timed out."""

    def __init__(self, message: str) -> None:
        super().__init__(0, "SERVER_UNREACHABLE", message)


class SpareSetuApiClient:
    """Session-backed HTTP client communicating with the Spare Setu backend."""

    def __init__(
        self,
        base_url: str = "http://localhost:3000",
        *,
        session: requests.Session | None = None,
        timeout_sec: float = 20.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._session = session or requests.Session()
        self.timeout_sec = timeout_sec
        self.active_organization_id: str | None = None

    def set_base_url(self, base_url: str) -> None:
        """Update the target backend origin."""
        self.base_url = base_url.strip().rstrip("/")

    def export_cookies(self) -> list[dict[str, Any]]:
        """Serialize current session cookies for secure local persistence."""
        exported: list[dict[str, Any]] = []
        for cookie in self._session.cookies:
            exported.append(
                {
                    "name": cookie.name,
                    "value": cookie.value,
                    "domain": cookie.domain,
                    "path": cookie.path,
                    "secure": bool(cookie.secure),
                    "expires": cookie.expires,
                }
            )
        return exported

    def load_cookies(self, cookies: list[dict[str, Any]]) -> None:
        """Restore previously saved cookies into the requests Session jar."""
        self._session.cookies.clear()
        for item in cookies:
            c = create_cookie(
                name=str(item["name"]),
                value=item.get("value"),
                domain=str(item.get("domain", "")),
                path=str(item.get("path", "/")),
                secure=bool(item.get("secure", False)),
                expires=item.get("expires"),
            )
            self._session.cookies.set_cookie(c)

    def clear_cookies(self) -> None:
        """Clear in-memory cookies."""
        self._session.cookies.clear()

    def _request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
        include_org_header: bool = True,
    ) -> Any:
        url = f"{self.base_url}{path}"
        headers: dict[str, str] = {
            "Accept": "application/json",
            "X-Request-Id": str(uuid.uuid4()),
        }
        if path.startswith("/api/auth/"):
            # Better Auth rejects state-changing /api/auth/* requests with missing/null Origin.
            headers["Origin"] = self.base_url
        if json_body is not None:
            headers["Content-Type"] = "application/json"
        if include_org_header and self.active_organization_id:
            headers["X-Organization-Id"] = self.active_organization_id

        try:
            resp = self._session.request(
                method=method,
                url=url,
                json=json_body,
                params=params,
                headers=headers,
                timeout=self.timeout_sec,
            )
        except requests.Timeout as exc:
            raise ApiConnectionError(
                f"Request to {self.base_url} timed out. Check your connection and try again."
            ) from exc
        except requests.RequestException as exc:
            raise ApiConnectionError(
                f"Could not reach Spare Setu server at {self.base_url}: {exc}"
            ) from exc

        payload: Any = None
        if resp.status_code != 204 and resp.content:
            try:
                payload = resp.json()
            except ValueError:
                payload = None

        if not resp.ok:
            retry_after: int | None = None
            raw_retry = resp.headers.get("retry-after")
            if raw_retry and raw_retry.isdigit():
                retry_after = int(raw_retry)

            # Parse Spare Setu error envelope or Better Auth error JSON
            if isinstance(payload, dict) and isinstance(payload.get("error"), dict):
                err = payload["error"]
                details = err.get("details")
                if isinstance(details, dict) and "retryAfterSec" in details:
                    retry_after = int(details["retryAfterSec"])
                raise ApiError(
                    resp.status_code,
                    str(err.get("code") or f"HTTP_{resp.status_code}"),
                    str(err.get("message") or f"Request failed ({resp.status_code})"),
                    details=details,
                    retry_after_sec=retry_after,
                )
            if isinstance(payload, dict):
                raise ApiError(
                    resp.status_code,
                    str(payload.get("code") or f"HTTP_{resp.status_code}"),
                    str(payload.get("message") or f"Request failed ({resp.status_code})"),
                    details=payload,
                    retry_after_sec=retry_after,
                )
            raise ApiError(
                resp.status_code,
                f"HTTP_{resp.status_code}",
                f"Server returned HTTP {resp.status_code}",
                retry_after_sec=retry_after,
            )

        return payload

    # ------------------------------------------------------------------ Health
    def health(self) -> dict[str, Any]:
        """Ping /health to verify backend and Postgres availability."""
        data = self._request("GET", "/health", include_org_header=False)
        return dict(data or {})

    # ------------------------------------------------------------- Better Auth
    def send_phone_otp(self, phone_number: str) -> dict[str, Any]:
        """Send a 6-digit SMS OTP to an Indian mobile number (+91...)."""
        data = self._request(
            "POST",
            "/api/auth/phone-number/send-otp",
            json_body={"phoneNumber": phone_number},
            include_org_header=False,
        )
        return dict(data or {})

    def verify_phone_otp(self, phone_number: str, code: str) -> dict[str, Any]:
        """Verify 6-digit SMS OTP and establish a Better Auth session cookie."""
        data = self._request(
            "POST",
            "/api/auth/phone-number/verify",
            json_body={"phoneNumber": phone_number, "code": code},
            include_org_header=False,
        )
        return dict(data or {})

    def send_email_otp(self, email: str) -> dict[str, Any]:
        """Send a 6-digit email sign-in OTP."""
        data = self._request(
            "POST",
            "/api/auth/email-otp/send-verification-otp",
            json_body={"email": email, "type": "sign-in"},
            include_org_header=False,
        )
        return dict(data or {})

    def verify_email_otp(self, email: str, otp: str) -> dict[str, Any]:
        """Verify 6-digit email OTP and establish a Better Auth session cookie."""
        data = self._request(
            "POST",
            "/api/auth/sign-in/email-otp",
            json_body={"email": email, "otp": otp},
            include_org_header=False,
        )
        return dict(data or {})

    def sign_in_email_password(self, email: str, password: str) -> dict[str, Any]:
        """Sign in with verified email and password."""
        data = self._request(
            "POST",
            "/api/auth/sign-in/email",
            json_body={"email": email, "password": password},
            include_org_header=False,
        )
        return dict(data or {})

    def get_session(self) -> dict[str, Any] | None:
        """Return active Better Auth { user, session } or None when unauthenticated."""
        data = self._request("GET", "/api/auth/get-session", include_org_header=False)
        if not data or not isinstance(data, dict) or not data.get("user"):
            return None
        return data

    def sign_out(self) -> None:
        """Invalidate the current server session and clear cookies."""
        try:
            self._request("POST", "/api/auth/sign-out", json_body={}, include_org_header=False)
        finally:
            self.clear_cookies()
            self.active_organization_id = None

    def set_active_organization(self, organization_id: str) -> dict[str, Any]:
        """Set activeOrganizationId on the Better Auth session."""
        data = self._request(
            "POST",
            "/api/auth/organization/set-active",
            json_body={"organizationId": organization_id},
            include_org_header=False,
        )
        self.active_organization_id = organization_id
        return dict(data or {})

    # ------------------------------------------------------- User & Businesses
    def get_me(self) -> dict[str, Any]:
        """Fetch current user profile, activeBusinessId, and memberships."""
        data = self._request("GET", "/v1/me", include_org_header=False)
        return dict(data or {})

    def list_my_businesses(self) -> list[dict[str, Any]]:
        """Fetch caller's businesses with KYB verificationStatus & profileComplete."""
        data = self._request("GET", "/v1/businesses/mine", include_org_header=False)
        return list(data or [])

    def get_active_business(self) -> dict[str, Any]:
        """Fetch active business profile and resolved permissions."""
        data = self._request("GET", "/v1/businesses/me")
        return dict(data or {})

    # --------------------------------------------------------------- Inventory
    def list_inventory_page(
        self, *, cursor: str | None = None, limit: int = 100
    ) -> dict[str, Any]:
        """Fetch one page of the active shop's inventory items."""
        params: dict[str, Any] = {"limit": min(max(limit, 1), 100)}
        if cursor:
            params["cursor"] = cursor
        data = self._request("GET", "/v1/inventory", params=params)
        return dict(data or {"items": [], "nextCursor": None})

    def list_all_inventory(self, *, limit: int = 100) -> list[dict[str, Any]]:
        """Paginate through all non-archived inventory items for the active shop."""
        all_items: list[dict[str, Any]] = []
        cursor: str | None = None
        while True:
            page = self.list_inventory_page(cursor=cursor, limit=limit)
            items = list(page.get("items") or [])
            all_items.extend(items)
            next_cursor = page.get("nextCursor")
            if not next_cursor:
                break
            cursor = str(next_cursor)
        return all_items

    def create_inventory_item(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Create a new inventory_item on Spare Setu (POST /v1/inventory)."""
        data = self._request("POST", "/v1/inventory", json_body=payload)
        return dict(data or {})

    def update_inventory_item(
        self, item_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Update an existing inventory_item (PATCH /v1/inventory/:id)."""
        data = self._request("PATCH", f"/v1/inventory/{item_id}", json_body=payload)
        return dict(data or {})

    def confirm_inventory_items(self, item_ids: list[str]) -> int:
        """Batch-confirm unchanged active items (POST /v1/inventory/confirm)."""
        if not item_ids:
            return 0
        total_confirmed = 0
        for i in range(0, len(item_ids), 1000):
            chunk = item_ids[i : i + 1000]
            data = self._request(
                "POST", "/v1/inventory/confirm", json_body={"ids": chunk}
            )
            total_confirmed += int((data or {}).get("confirmed", 0))
        return total_confirmed

    def import_inventory_csv(self, filename: str, csv_text: str) -> dict[str, Any]:
        """Submit a bulk CSV import job (POST /v1/inventory/import)."""
        data = self._request(
            "POST",
            "/v1/inventory/import",
            json_body={"filename": filename[:120], "csv": csv_text},
        )
        return dict(data or {})

    def get_import_job(self, job_id: str) -> dict[str, Any]:
        """Poll a bulk import job status (GET /v1/inventory/imports/:id)."""
        data = self._request("GET", f"/v1/inventory/imports/{job_id}")
        return dict(data or {})
