"""Tests for SpareSetuApiClient, DPAPI AuthService, and InventorySyncEngine."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from core.product_id_generator import ProductIdGenerator
from core.product_matcher import ProductMatcher
from core.sync_engine import InventorySyncEngine
from database.local_db import LocalDatabase
from database.models import NormalizedRowResult
from services.api_client import ApiError, SpareSetuApiClient
from services.auth_service import AuthService, AuthValidationError


class FakeResponse:
    def __init__(
        self,
        status_code: int,
        payload: Any = None,
        headers: dict[str, str] | None = None,
        cookies: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}
        self.cookies = cookies or {}
        self.ok = 200 <= status_code < 300
        self.content = b"" if payload is None else json.dumps(payload).encode("utf-8")

    def json(self) -> Any:
        return self._payload


class FakeHttpSession:
    """In-memory mock of requests.Session simulating Spare Setu backend routes."""

    def __init__(self) -> None:
        from requests.cookies import RequestsCookieJar

        self.cookies = RequestsCookieJar()
        self.calls: list[tuple[str, str, dict[str, Any] | None, dict[str, str]]] = []
        self.cloud_items: list[dict[str, Any]] = [
            {
                "id": "item_cloud_1",
                "organizationId": "org_1",
                "title": "SKF Bearing 6205-2RS",
                "rawPartNumber": "6205-2RS",
                "brandText": "SKF",
                "unit": "piece",
                "quantity": 10,
                "unitPricePaise": 42000,
            }
        ]
        self.next_created_num = 2
        self.active_org_id: str | None = None
        self.signed_in = False
        self.bulk_jobs: list[dict[str, Any]] = []

    def request(
        self,
        *,
        method: str,
        url: str,
        json: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
        timeout: float = 20.0,
    ) -> FakeResponse:
        path = url.split("localhost:3000", 1)[-1]
        hdrs = dict(headers or {})
        self.calls.append((method, path, json, hdrs))

        if path == "/health":
            return FakeResponse(200, {"ok": True, "db": "up"})

        if path == "/api/auth/phone-number/send-otp":
            return FakeResponse(200, {"status": True})

        if path == "/api/auth/phone-number/verify":
            if json and json.get("code") == "000000":
                return FakeResponse(
                    400, {"code": "INVALID_OTP", "message": "Invalid OTP"}
                )
            self.signed_in = True
            self.cookies.set("sparesetu.session_token", "tok_abc123", domain="localhost")
            return FakeResponse(200, {"user": {"id": "usr_1"}, "token": "tok_abc123"})

        if path == "/api/auth/email-otp/send-verification-otp":
            return FakeResponse(200, {"success": True})

        if path == "/api/auth/sign-in/email-otp":
            self.signed_in = True
            self.cookies.set("sparesetu.session_token", "tok_email", domain="localhost")
            return FakeResponse(200, {"user": {"id": "usr_1"}})

        if path == "/api/auth/sign-in/email":
            self.signed_in = True
            self.cookies.set("sparesetu.session_token", "tok_pwd", domain="localhost")
            return FakeResponse(200, {"user": {"id": "usr_1"}})

        if path == "/api/auth/get-session":
            if not self.signed_in and not self.cookies.get("sparesetu.session_token"):
                return FakeResponse(200, None)
            return FakeResponse(
                200,
                {
                    "user": {
                        "id": "usr_1",
                        "name": "Harsh Spares",
                        "phone": "+919876543210",
                        "emailVerified": False,
                        "phoneNumberVerified": True,
                    },
                    "session": {"id": "sess_1", "activeOrganizationId": self.active_org_id},
                },
            )

        if path == "/api/auth/sign-out":
            self.signed_in = False
            self.cookies.clear()
            return FakeResponse(200, {"success": True})

        if path == "/api/auth/organization/set-active":
            if not hdrs.get("Origin"):
                return FakeResponse(
                    403, {"code": "MISSING_OR_NULL_ORIGIN", "message": "Missing or null Origin"}
                )
            self.active_org_id = str((json or {}).get("organizationId"))
            return FakeResponse(200, {"id": self.active_org_id})

        if path == "/v1/me":
            return FakeResponse(
                200,
                {
                    "user": {
                        "id": "usr_1",
                        "name": "Harsh Spares",
                        "phone": "+919876543210",
                    },
                    "activeBusinessId": self.active_org_id,
                    "businesses": [
                        {"id": "org_1", "name": "Nagpur Bearing Co", "role": "owner"},
                        {"id": "org_2", "name": "Incomplete Shop", "role": "owner"},
                    ],
                },
            )

        if path == "/v1/businesses/mine":
            return FakeResponse(
                200,
                [
                    {
                        "id": "org_1",
                        "name": "Nagpur Bearing Co",
                        "role": "owner",
                        "verificationStatus": "verified",
                        "profileComplete": True,
                    },
                    {
                        "id": "org_2",
                        "name": "Incomplete Shop",
                        "role": "owner",
                        "verificationStatus": "unverified",
                        "profileComplete": False,
                    },
                ],
            )

        if path == "/v1/inventory" and method == "GET":
            assert hdrs.get("X-Organization-Id") == "org_1"
            return FakeResponse(200, {"items": self.cloud_items, "nextCursor": None})

        if path == "/v1/inventory" and method == "POST":
            assert hdrs.get("X-Organization-Id") == "org_1"
            new_id = f"item_cloud_{self.next_created_num}"
            self.next_created_num += 1
            created = {"id": new_id, "organizationId": "org_1", **(json or {})}
            self.cloud_items.append(created)
            return FakeResponse(201, created)

        if path.startswith("/v1/inventory/") and method == "PATCH":
            item_id = path.rsplit("/", 1)[-1]
            for it in self.cloud_items:
                if it["id"] == item_id:
                    it.update(json or {})
                    return FakeResponse(200, it)
            return FakeResponse(
                404, {"error": {"code": "NOT_FOUND", "message": "Inventory item not found"}}
            )

        if path == "/v1/inventory/confirm" and method == "POST":
            ids = list((json or {}).get("ids") or [])
            return FakeResponse(200, {"confirmed": len(ids)})

        if path == "/v1/inventory/import" and method == "POST":
            job = {
                "id": "job_1",
                "status": "completed",
                "createdRows": 105,
                "updatedRows": 0,
                "failedRows": 0,
                "errors": [],
            }
            self.bulk_jobs.append(job)
            return FakeResponse(202, job)

        return FakeResponse(
            404, {"error": {"code": "NOT_FOUND", "message": f"Unknown route {path}"}}
        )


def test_real_auth_dpapi_restore_and_profile_complete_guard(tmp_path: Path) -> None:
    db_path = tmp_path / "auth.db"
    cookie_path = tmp_path / "session.dpapi"
    fake_http = FakeHttpSession()
    client = SpareSetuApiClient("http://localhost:3000", session=fake_http)  # type: ignore[arg-type]

    db1 = LocalDatabase(db_path)
    auth1 = AuthService(db1, api_client=client, session_store_path=cookie_path)

    assert auth1.request_phone_otp("9876543210") == "+919876543210"
    with pytest.raises(ApiError) as exc_info:
        auth1.verify_phone_otp("9876543210", "000000")
    assert exc_info.value.code == "INVALID_OTP"

    session = auth1.verify_phone_otp("9876543210", "123456")
    assert session.user_name == "Harsh Spares"
    assert len(session.businesses) == 2

    # Incomplete business profile cannot be selected for sync
    with pytest.raises(AuthValidationError):
        auth1.select_active_shop("org_2")

    chosen = auth1.select_active_shop("org_1")
    assert chosen.organization_id == "org_1"
    assert cookie_path.exists()
    # Verify /api/auth/* requests include Origin while /v1/* do not
    auth_calls = [c for c in fake_http.calls if c[1].startswith("/api/auth/")]
    assert auth_calls and all(c[3].get("Origin") == "http://localhost:3000" for c in auth_calls)
    db1.close()

    # Restart simulation: new AuthService restores DPAPI cookies and verifies session
    fake_http2 = FakeHttpSession()
    client2 = SpareSetuApiClient("http://localhost:3000", session=fake_http2)  # type: ignore[arg-type]
    db2 = LocalDatabase(db_path)
    auth2 = AuthService(db2, api_client=client2, session_store_path=cookie_path)
    restored = auth2.restore_saved_session()
    assert restored is not None
    assert restored.active_shop.organization_id == "org_1"
    assert fake_http2.cookies.get("sparesetu.session_token") == "tok_abc123"

    auth2.sign_out()
    assert not cookie_path.exists()
    assert db2.get_auth_session() is None
    db2.close()


def test_cloud_pull_and_diff_sync_create_update_confirm(
    tmp_path: Path,
) -> None:
    db = LocalDatabase(tmp_path / "sync.db")
    fake_http = FakeHttpSession()
    client = SpareSetuApiClient("http://localhost:3000", session=fake_http)  # type: ignore[arg-type]
    auth = AuthService(
        db, api_client=client, session_store_path=tmp_path / "session.dpapi"
    )
    auth.verify_phone_otp("9876543210", "123456")
    shop = auth.select_active_shop("org_1")

    engine = InventorySyncEngine(db, client)
    pull_report = engine.pull_cloud_inventory(shop.organization_id, shop.name)
    assert pull_report.total_cloud_items == 1
    assert pull_report.imported_new == 1

    local_prods = db.list_local_products("org_1")
    assert len(local_prods) == 1
    assert local_prods[0].internal_product_id == "part-00001"
    assert local_prods[0].remote_item_id == "item_cloud_1"

    src = db.upsert_source("Spares", tmp_path / "spares.xlsx", "Stock", header_row=1)
    matcher = ProductMatcher(db)
    id_gen = ProductIdGenerator(db)

    # Excel has:
    # - 6205-2RS updated quantity 10 -> 25 (should PATCH)
    # - New item Fenner Belt B-52 (should POST and get remote_item_id)
    rows = [
        NormalizedRowResult(
            2,
            {
                "sku": "6205-2RS",
                "product_name": "SKF Bearing 6205-2RS",
                "brand": "SKF",
                "unit": "piece",
                "quantity": 25,
                "selling_price": 420.0,
            },
        ),
        NormalizedRowResult(
            3,
            {
                "sku": "B-52",
                "product_name": "Fenner V-Belt B-52",
                "brand": "Fenner",
                "unit": "piece",
                "quantity": 30,
                "selling_price": 265.0,
            },
        ),
    ]
    match_res, summary = matcher.match_rows(
        company_id="org_1", source_id=src.id, normalized_rows=rows
    )
    assert summary.existing_count == 1
    assert summary.new_count == 1
    assert match_res[0].sync_action == "update"
    assert match_res[1].sync_action == "create"

    matcher.apply_matches_and_assign_ids(
        company_id="org_1", source_id=src.id, results=match_res, id_generator=id_gen
    )
    sync_report = engine.sync_to_backend(
        shop=shop, source_id=src.id, filename="spares.xlsx", results=match_res
    )
    assert sync_report.created_count == 1
    assert sync_report.updated_count == 1
    assert sync_report.failed_count == 0
    assert match_res[1].matched_product is not None
    assert match_res[1].matched_product.remote_item_id == "item_cloud_2"

    # Re-run unchanged -> should batch-confirm via POST /v1/inventory/confirm
    match_res2, _ = matcher.match_rows(
        company_id="org_1", source_id=src.id, normalized_rows=rows
    )
    assert match_res2[0].sync_action == "confirm"
    assert match_res2[1].sync_action == "confirm"
    sync_report2 = engine.sync_to_backend(
        shop=shop, source_id=src.id, filename="spares.xlsx", results=match_res2
    )
    assert sync_report2.confirmed_count == 2
    db.close()


def test_bulk_import_fallback_above_100_new_items(tmp_path: Path) -> None:
    db = LocalDatabase(tmp_path / "bulk.db")
    fake_http = FakeHttpSession()
    client = SpareSetuApiClient("http://localhost:3000", session=fake_http)  # type: ignore[arg-type]
    auth = AuthService(
        db, api_client=client, session_store_path=tmp_path / "session.dpapi"
    )
    auth.verify_phone_otp("9876543210", "123456")
    shop = auth.select_active_shop("org_1")

    src = db.upsert_source("Bulk", tmp_path / "bulk.xlsx", "Stock", header_row=1)
    matcher = ProductMatcher(db)
    id_gen = ProductIdGenerator(db)
    rows = [
        NormalizedRowResult(
            i + 2, {"product_name": f"Spare Part {i}", "quantity": 5, "selling_price": 100.0}
        )
        for i in range(105)
    ]
    match_res, _ = matcher.match_rows(
        company_id="org_1", source_id=src.id, normalized_rows=rows
    )
    matcher.apply_matches_and_assign_ids(
        company_id="org_1", source_id=src.id, results=match_res, id_generator=id_gen
    )

    engine = InventorySyncEngine(db, client)
    report = engine.sync_to_backend(
        shop=shop, source_id=src.id, filename="bulk.xlsx", results=match_res
    )
    assert report.used_bulk_import is True
    assert report.bulk_job_id == "job_1"
    assert report.created_count == 105
    db.close()


def test_env_switching_development_and_production(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from config.settings import get_active_env, get_api_base_url, load_env_file

    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "# Environment switch test",
                'DATABRIDGE_ENV="production"',
                "DATABRIDGE_DEV_API_URL=http://localhost:3000/",
                "DATABRIDGE_PROD_API_URL=https://spare-setu-703291f54fc9.herokuapp.com/",
            ]
        ),
        encoding="utf-8",
    )

    for key in (
        "DATABRIDGE_ENV",
        "DATABRIDGE_DEV_API_URL",
        "DATABRIDGE_PROD_API_URL",
        "DATABRIDGE_API_URL",
    ):
        monkeypatch.delenv(key, raising=False)

    load_env_file(env_file, override=True)
    assert get_active_env() == "production"
    assert get_api_base_url() == "https://spare-setu-703291f54fc9.herokuapp.com"

    monkeypatch.setenv("DATABRIDGE_ENV", "development")
    assert get_active_env() == "development"
    assert get_api_base_url() == "http://localhost:3000"

    monkeypatch.setenv("DATABRIDGE_API_URL", "https://custom.sparesetu.test/")
    assert get_api_base_url() == "https://custom.sparesetu.test"


def test_restore_saved_session_skips_when_env_url_changes(tmp_path: Path) -> None:
    db_path = tmp_path / "env_switch.db"
    cookie_path = tmp_path / "session.dpapi"

    # Sign in against local dev backend
    db1 = LocalDatabase(db_path)
    dev_client = SpareSetuApiClient("http://localhost:3000", session=FakeHttpSession())  # type: ignore[arg-type]
    auth_dev = AuthService(db1, api_client=dev_client, session_store_path=cookie_path)
    auth_dev.verify_phone_otp("9876543210", "123456")
    auth_dev.select_active_shop("org_1")
    db1.close()

    # Restart configured for hosted production URL: must NOT send local session to prod
    db2 = LocalDatabase(db_path)
    prod_url = "https://spare-setu-703291f54fc9.herokuapp.com"
    prod_client = SpareSetuApiClient(prod_url, session=FakeHttpSession())  # type: ignore[arg-type]
    auth_prod = AuthService(db2, api_client=prod_client, session_store_path=cookie_path)
    assert auth_prod.restore_saved_session() is None
    assert auth_prod.base_url == prod_url
    db2.close()


def test_shop_login_widget_env_dropdown(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import os
    from PySide6.QtWidgets import QApplication
    from desktop.shop_login import ShopLoginWidget

    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance() or QApplication([])
    assert app is not None

    monkeypatch.setenv("DATABRIDGE_DEV_API_URL", "http://localhost:3000")
    monkeypatch.setenv(
        "DATABRIDGE_PROD_API_URL", "https://spare-setu-703291f54fc9.herokuapp.com"
    )
    monkeypatch.delenv("DATABRIDGE_API_URL", raising=False)

    db = LocalDatabase(tmp_path / "ui_env.db")
    client = SpareSetuApiClient("https://spare-setu-703291f54fc9.herokuapp.com", session=FakeHttpSession())  # type: ignore[arg-type]
    auth = AuthService(db, api_client=client, session_store_path=tmp_path / "session.dpapi")

    widget = ShopLoginWidget(auth)
    assert widget.env_combo.currentData() == "production"
    assert widget.base_url_edit.text() == "https://spare-setu-703291f54fc9.herokuapp.com"

    dev_idx = widget.env_combo.findData("development")
    widget.env_combo.setCurrentIndex(dev_idx)
    assert widget.base_url_edit.text() == "http://localhost:3000"
    assert auth.base_url == "http://localhost:3000"

    prod_idx = widget.env_combo.findData("production")
    widget.env_combo.setCurrentIndex(prod_idx)
    assert widget.base_url_edit.text() == "https://spare-setu-703291f54fc9.herokuapp.com"
    assert auth.base_url == "https://spare-setu-703291f54fc9.herokuapp.com"
    widget.close()
    db.close()
