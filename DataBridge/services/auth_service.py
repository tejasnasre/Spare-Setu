"""Live Spare Setu shop authentication & DPAPI-protected session persistence."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
from dataclasses import dataclass
import json
import logging
from pathlib import Path
import re
import sys

from config.settings import DEFAULT_API_BASE_URL, get_session_store_path
from database.local_db import LocalDatabase
from services.api_client import ApiConnectionError, ApiError, SpareSetuApiClient

logger = logging.getLogger("databridge.auth_service")

INDIAN_MOBILE_RE = re.compile(r"^\+91[6-9][0-9]{9}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
OTP_RE = re.compile(r"^[0-9]{6}$")


class AuthValidationError(ValueError):
    """Raised when credentials, OTP format, or shop profile rules fail."""


@dataclass(frozen=True, slots=True)
class ShopMembership:
    """Represents a Spare Setu business/shop membership."""

    organization_id: str
    name: str
    role: str
    verification_status: str = "pending"
    profile_complete: bool = True

    @property
    def can_sync_inventory(self) -> bool:
        """Return True if role permits inventory:create and inventory:update."""
        return self.role in ("owner", "admin", "store_keeper", "sales")

    @property
    def can_bulk_import(self) -> bool:
        """Return True if role permits POST /v1/inventory/import."""
        return self.role in ("owner", "admin", "store_keeper")


@dataclass(slots=True)
class AuthSessionState:
    """Active authenticated user and selected shop context."""

    user_id: str
    user_name: str
    identifier: str
    auth_method: str
    businesses: list[ShopMembership]
    active_shop: ShopMembership
    base_url: str = DEFAULT_API_BASE_URL
    is_preview_mode: bool = False


def normalize_indian_mobile(raw: str) -> str:
    """Normalize 10-digit or +91 Indian mobile input into E.164 (+91XXXXXXXXXX)."""
    digits = re.sub(r"[\s\-()]", "", raw.strip())
    if digits.startswith("+91") and len(digits) == 13:
        candidate = digits
    elif digits.startswith("91") and len(digits) == 12:
        candidate = f"+{digits}"
    elif len(digits) == 10 and digits[0] in "6789":
        candidate = f"+91{digits}"
    else:
        raise AuthValidationError(
            "Enter a valid 10-digit Indian mobile number (e.g. +919876543210)."
        )
    if not INDIAN_MOBILE_RE.match(candidate):
        raise AuthValidationError(
            "Enter a valid Indian mobile number starting with 6-9."
        )
    return candidate


# --------------------------------------------------------------- DPAPI Helpers
class _DATA_BLOB(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_ubyte)),
    ]


def _dpapi_protect(raw_bytes: bytes) -> bytes:
    if sys.platform != "win32":
        return raw_bytes
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32

    in_buf = (ctypes.c_ubyte * len(raw_bytes)).from_buffer_copy(raw_bytes)
    in_blob = _DATA_BLOB(len(raw_bytes), in_buf)
    out_blob = _DATA_BLOB()

    if not crypt32.CryptProtectData(
        ctypes.byref(in_blob),
        "DataBridgeSession",
        None,
        None,
        None,
        0,
        ctypes.byref(out_blob),
    ):
        raise OSError("Windows DPAPI CryptProtectData failed")
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        kernel32.LocalFree(out_blob.pbData)


def _dpapi_unprotect(enc_bytes: bytes) -> bytes:
    if sys.platform != "win32":
        return enc_bytes
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32

    in_buf = (ctypes.c_ubyte * len(enc_bytes)).from_buffer_copy(enc_bytes)
    in_blob = _DATA_BLOB(len(enc_bytes), in_buf)
    out_blob = _DATA_BLOB()

    if not crypt32.CryptUnprotectData(
        ctypes.byref(in_blob),
        None,
        None,
        None,
        None,
        0,
        ctypes.byref(out_blob),
    ):
        raise OSError("Windows DPAPI CryptUnprotectData failed")
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        kernel32.LocalFree(out_blob.pbData)


class AuthService:
    """Real Spare Setu Better Auth service with DPAPI-encrypted cookie persistence."""

    def __init__(
        self,
        db: LocalDatabase,
        *,
        api_client: SpareSetuApiClient | None = None,
        base_url: str = DEFAULT_API_BASE_URL,
        session_store_path: Path | None = None,
    ) -> None:
        self._db = db
        self.api = api_client or SpareSetuApiClient(base_url=base_url)
        self._session_store_path = session_store_path or get_session_store_path()
        self._session: AuthSessionState | None = None

    @property
    def base_url(self) -> str:
        return self.api.base_url

    @base_url.setter
    def base_url(self, value: str) -> None:
        self.api.set_base_url(value)

    @property
    def current_session(self) -> AuthSessionState | None:
        return self._session

    def _save_protected_cookies(self) -> None:
        cookies = self.api.export_cookies()
        payload = json.dumps(cookies).encode("utf-8")
        protected = _dpapi_protect(payload)
        self._session_store_path.parent.mkdir(parents=True, exist_ok=True)
        self._session_store_path.write_bytes(protected)

    def _load_protected_cookies(self) -> bool:
        if not self._session_store_path.exists():
            return False
        try:
            raw = self._session_store_path.read_bytes()
            plain = _dpapi_unprotect(raw)
            cookies = json.loads(plain.decode("utf-8"))
            if isinstance(cookies, list) and cookies:
                self.api.load_cookies(cookies)
                return True
        except Exception as exc:
            logger.warning("Failed to decrypt saved session cookies: %s", exc)
        return False

    def _clear_protected_cookies(self) -> None:
        if self._session_store_path.exists():
            try:
                self._session_store_path.unlink()
            except OSError:
                pass

    def _fetch_businesses_and_user(
        self,
        *,
        fallback_identifier: str,
        auth_method: str,
    ) -> AuthSessionState:
        me = self.api.get_me()
        user = dict(me.get("user") or {})
        raw_businesses = self.api.list_my_businesses()

        businesses = [
            ShopMembership(
                organization_id=str(b["id"]),
                name=str(b.get("name") or "Unnamed Business"),
                role=str(b.get("role") or "viewer"),
                verification_status=str(b.get("verificationStatus") or "unverified"),
                profile_complete=bool(b.get("profileComplete", True)),
            )
            for b in raw_businesses
        ]

        if not businesses:
            raise AuthValidationError(
                "No shop/business is linked to this account yet. "
                "Create or join a business in the Spare Setu app first."
            )

        active_biz_id = me.get("activeBusinessId")
        active_shop = next(
            (b for b in businesses if b.organization_id == active_biz_id),
            businesses[0],
        )

        user_name = str(user.get("name") or fallback_identifier)
        identifier = str(
            user.get("phoneNumber")
            or user.get("phone")
            or user.get("email")
            or fallback_identifier
        )
        if identifier.endswith("@phone.sparesetu.in") and user.get("phone"):
            identifier = str(user["phone"])

        state = AuthSessionState(
            user_id=str(user.get("id") or ""),
            user_name=user_name,
            identifier=identifier,
            auth_method=auth_method,
            businesses=businesses,
            active_shop=active_shop,
            base_url=self.api.base_url,
            is_preview_mode=False,
        )
        self._session = state
        return state

    def restore_saved_session(self) -> AuthSessionState | None:
        """Restore saved DPAPI cookies and verify the session against the backend."""
        rec = self._db.get_auth_session()
        if rec is None:
            return None

        configured_base = self.api.base_url.rstrip("/")
        saved_base = (rec.base_url or "").strip().rstrip("/")
        if saved_base and saved_base != configured_base:
            logger.info(
                "Saved session targets %s, while active config targets %s; skipping auto-restore",
                saved_base,
                configured_base,
            )
            return None

        self.api.set_base_url(configured_base)
        if not self._load_protected_cookies():
            self._db.clear_auth_session()
            return None

        try:
            sess = self.api.get_session()
            if sess is None:
                self.sign_out()
                return None
            state = self._fetch_businesses_and_user(
                fallback_identifier=rec.identifier,
                auth_method=rec.auth_method,
            )
            saved_shop = next(
                (b for b in state.businesses if b.organization_id == rec.shop_id),
                state.active_shop,
            )
            state.active_shop = saved_shop
            self.api.active_organization_id = saved_shop.organization_id
            return state
        except ApiConnectionError:
            # Propagate connection error so the login gate can surface a retry banner
            raise
        except (ApiError, AuthValidationError) as exc:
            logger.info("Saved session invalid or expired (%s); clearing", exc)
            self.sign_out()
            return None

    def request_phone_otp(self, raw_phone: str) -> str:
        """Validate Indian mobile number and request a 6-digit SMS OTP."""
        normalized = normalize_indian_mobile(raw_phone)
        self.api.send_phone_otp(normalized)
        return normalized

    def verify_phone_otp(self, raw_phone: str, code: str) -> AuthSessionState:
        """Verify 6-digit SMS OTP against Better Auth and load shop memberships."""
        normalized = normalize_indian_mobile(raw_phone)
        clean_code = code.strip()
        if not OTP_RE.match(clean_code):
            raise AuthValidationError("Enter a valid 6-digit OTP code.")
        self.api.verify_phone_otp(normalized, clean_code)
        return self._fetch_businesses_and_user(
            fallback_identifier=normalized, auth_method="phone_otp"
        )

    def request_email_otp(self, raw_email: str) -> str:
        """Validate email address and request a 6-digit email sign-in OTP."""
        email = raw_email.strip().lower()
        if not EMAIL_RE.match(email):
            raise AuthValidationError("Enter a valid email address.")
        self.api.send_email_otp(email)
        return email

    def verify_email_otp(self, raw_email: str, otp: str) -> AuthSessionState:
        """Verify 6-digit email OTP against Better Auth and load shop memberships."""
        email = raw_email.strip().lower()
        if not EMAIL_RE.match(email):
            raise AuthValidationError("Enter a valid email address.")
        clean_otp = otp.strip()
        if not OTP_RE.match(clean_otp):
            raise AuthValidationError("Enter a valid 6-digit OTP code.")
        self.api.verify_email_otp(email, clean_otp)
        return self._fetch_businesses_and_user(
            fallback_identifier=email, auth_method="email_otp"
        )

    def sign_in_with_password(self, raw_email: str, password: str) -> AuthSessionState:
        """Sign in with verified email and password (min 10 chars)."""
        email = raw_email.strip().lower()
        if not EMAIL_RE.match(email):
            raise AuthValidationError("Enter a valid email address.")
        if len(password) < 10:
            raise AuthValidationError(
                "Password must be at least 10 characters (matching Spare Setu rules)."
            )
        self.api.sign_in_email_password(email, password)
        return self._fetch_businesses_and_user(
            fallback_identifier=email, auth_method="password"
        )

    def select_active_shop(self, organization_id: str) -> ShopMembership:
        """Select active shop on server, save DPAPI cookies & SQLite session."""
        if self._session is None:
            raise AuthValidationError("Sign in before selecting a shop.")
        shop = next(
            (s for s in self._session.businesses if s.organization_id == organization_id),
            None,
        )
        if shop is None:
            raise AuthValidationError("Selected shop membership was not found.")
        if not shop.profile_complete:
            raise AuthValidationError(
                f"'{shop.name}' has not completed its business profile yet. "
                "Complete KYB onboarding in the Spare Setu app before syncing inventory."
            )

        self.api.set_active_organization(shop.organization_id)
        self._session.active_shop = shop
        self._save_protected_cookies()

        self._db.save_auth_session(
            user_id=self._session.user_id,
            user_name=self._session.user_name,
            identifier=self._session.identifier,
            auth_method=self._session.auth_method,
            shop_id=shop.organization_id,
            shop_name=shop.name,
            shop_role=shop.role,
            base_url=self.api.base_url,
            is_preview_mode=False,
        )
        self._db.add_activity_log(
            activity="Shop session connected",
            details=f"{shop.name} ({shop.role}) · {self.api.base_url}",
            records_label=self._session.identifier,
            status="success",
        )
        return shop

    def sign_out(self) -> None:
        """Sign out on server (best effort) and clear protected cookies + SQLite session."""
        try:
            self.api.sign_out()
        except ApiError:
            self.api.clear_cookies()
            self.api.active_organization_id = None
        self._session = None
        self._clear_protected_cookies()
        self._db.clear_auth_session()
