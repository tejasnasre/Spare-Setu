"""Stubbed local/preview shop authentication service (no live HTTP calls yet).

Live endpoints are documented in DataBridge/API_ENDPOINTS.md for review before
wiring requests.Session calls to Spare Setu's Better Auth and /v1/* routes.
"""

from __future__ import annotations

from dataclasses import dataclass
import re

from database.local_db import LocalDatabase

INDIAN_MOBILE_RE = re.compile(r"^\+91[6-9][0-9]{9}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
OTP_RE = re.compile(r"^[0-9]{6}$")

DEFAULT_API_BASE_URL = "http://localhost:3000"


class AuthValidationError(ValueError):
    """Raised when login credentials or OTP format fail client-side validation."""


@dataclass(frozen=True, slots=True)
class ShopMembership:
    """Represents a Spare Setu business/shop membership."""

    organization_id: str
    name: str
    role: str
    verification_status: str = "verified"

    @property
    def can_sync_inventory(self) -> bool:
        """Return True if role permits inventory:create and inventory:update."""
        return self.role in ("owner", "admin", "store_keeper", "sales")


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
    is_preview_mode: bool = True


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


def _default_preview_shops() -> list[ShopMembership]:
    return [
        ShopMembership(
            organization_id="org_nagpur_spares_demo",
            name="Nagpur Industrial Spares",
            role="owner",
            verification_status="verified",
        ),
        ShopMembership(
            organization_id="org_hingna_bearings_demo",
            name="Hingna Bearing & Hydraulics",
            role="store_keeper",
            verification_status="verified",
        ),
    ]


class AuthService:
    """Stubbed authentication & shop context service pending API endpoint approval."""

    def __init__(self, db: LocalDatabase, base_url: str = DEFAULT_API_BASE_URL) -> None:
        self._db = db
        self.base_url = base_url.rstrip("/")
        self._session: AuthSessionState | None = None

    @property
    def current_session(self) -> AuthSessionState | None:
        return self._session

    def restore_saved_session(self) -> AuthSessionState | None:
        """Restore non-secret preview session metadata from SQLite if present."""
        rec = self._db.get_auth_session()
        if rec is None:
            return None
        shops = _default_preview_shops()
        active = next(
            (s for s in shops if s.organization_id == rec.shop_id),
            ShopMembership(
                organization_id=rec.shop_id,
                name=rec.shop_name,
                role=rec.shop_role,
                verification_status="verified",
            ),
        )
        if active not in shops:
            shops = [active, *shops]
        self._session = AuthSessionState(
            user_id=rec.user_id,
            user_name=rec.user_name,
            identifier=rec.identifier,
            auth_method=rec.auth_method,
            businesses=shops,
            active_shop=active,
            base_url=rec.base_url,
            is_preview_mode=rec.is_preview_mode,
        )
        return self._session

    def request_phone_otp(self, raw_phone: str) -> str:
        """Validate phone number and simulate sending a 6-digit OTP."""
        normalized = normalize_indian_mobile(raw_phone)
        return normalized

    def verify_phone_otp(self, raw_phone: str, code: str) -> AuthSessionState:
        """Validate 6-digit OTP and open a preview shop session."""
        normalized = normalize_indian_mobile(raw_phone)
        if not OTP_RE.match(code.strip()):
            raise AuthValidationError("Enter a valid 6-digit OTP code (e.g. 123456).")
        return self._establish_preview_session(
            user_id="usr_phone_preview",
            user_name="Shop Owner",
            identifier=normalized,
            auth_method="phone_otp",
        )

    def request_email_otp(self, raw_email: str) -> str:
        """Validate email address and simulate sending a 6-digit email OTP."""
        email = raw_email.strip().lower()
        if not EMAIL_RE.match(email):
            raise AuthValidationError("Enter a valid email address.")
        return email

    def verify_email_otp(self, raw_email: str, otp: str) -> AuthSessionState:
        """Validate 6-digit email OTP and open a preview shop session."""
        email = self.request_email_otp(raw_email)
        if not OTP_RE.match(otp.strip()):
            raise AuthValidationError("Enter a valid 6-digit OTP code (e.g. 123456).")
        display_name = email.split("@", 1)[0].replace(".", " ").title()
        return self._establish_preview_session(
            user_id="usr_email_otp_preview",
            user_name=display_name or "Shop Admin",
            identifier=email,
            auth_method="email_otp",
        )

    def sign_in_with_password(self, raw_email: str, password: str) -> AuthSessionState:
        """Validate email + password (min 10 chars per Better Auth) for preview sign-in."""
        email = self.request_email_otp(raw_email)
        if len(password) < 10:
            raise AuthValidationError(
                "Password must be at least 10 characters (matching Spare Setu auth rules)."
            )
        display_name = email.split("@", 1)[0].replace(".", " ").title()
        return self._establish_preview_session(
            user_id="usr_password_preview",
            user_name=display_name or "Shop Admin",
            identifier=email,
            auth_method="password",
        )

    def _establish_preview_session(
        self,
        *,
        user_id: str,
        user_name: str,
        identifier: str,
        auth_method: str,
    ) -> AuthSessionState:
        shops = _default_preview_shops()
        session = AuthSessionState(
            user_id=user_id,
            user_name=user_name,
            identifier=identifier,
            auth_method=auth_method,
            businesses=shops,
            active_shop=shops[0],
            base_url=self.base_url,
            is_preview_mode=True,
        )
        self._session = session
        return session

    def select_active_shop(self, organization_id: str) -> ShopMembership:
        """Select and persist the active shop organization in SQLite."""
        if self._session is None:
            raise AuthValidationError("Sign in before selecting a shop.")
        shop = next(
            (s for s in self._session.businesses if s.organization_id == organization_id),
            None,
        )
        if shop is None:
            raise AuthValidationError("Selected shop membership was not found.")
        self._session.active_shop = shop
        self._db.save_auth_session(
            user_id=self._session.user_id,
            user_name=self._session.user_name,
            identifier=self._session.identifier,
            auth_method=self._session.auth_method,
            shop_id=shop.organization_id,
            shop_name=shop.name,
            shop_role=shop.role,
            base_url=self._session.base_url,
            is_preview_mode=self._session.is_preview_mode,
        )
        self._db.add_activity_log(
            activity="Shop session connected",
            details=f"{shop.name} ({shop.role}) · Preview mode",
            records_label=self._session.identifier,
            status="success",
        )
        return shop

    def sign_out(self) -> None:
        """Clear active session and persisted SQLite session metadata."""
        self._session = None
        self._db.clear_auth_session()
