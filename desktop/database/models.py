"""Typed data models and DTOs shared across DataBridge layers."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

FieldDataType = Literal["text", "number", "currency", "enum"]
SuggestionStatus = Literal["confident", "ambiguous", "unmapped"]
ActivityStatus = Literal["success", "warning", "error"]
MatchStatus = Literal["matched", "new", "uncertain", "invalid", "skipped"]
SyncAction = Literal["create", "update", "confirm", "skip", "error"]
ImportMode = Literal["initial_import", "stock_reconciliation"]


@dataclass(frozen=True, slots=True)
class StandardFieldSpec:
    """Definition of a target standard inventory field."""

    key: str
    label: str
    required: bool
    description: str
    data_type: FieldDataType = "text"


@dataclass(frozen=True, slots=True)
class ColumnInfo:
    """Metadata describing a detected Excel column in a header row."""

    index: int
    col_letter: str
    raw_name: str
    display_name: str
    is_blank: bool = False
    is_duplicate: bool = False


@dataclass(frozen=True, slots=True)
class HeaderCandidate:
    """Candidate header row scored by Excel header detection."""

    row_number: int
    score: float
    non_empty_count: int
    preview_values: tuple[str, ...] = ()


@dataclass(slots=True)
class SheetPreview:
    """Preview payload returned by the Excel reader for a worksheet and header row."""

    worksheet_name: str
    header_row: int
    columns: list[ColumnInfo]
    sample_rows: list[tuple[int, list[Any]]]
    total_rows_scanned: int
    warnings: list[str] = field(default_factory=list)
    detected_header_candidates: list[HeaderCandidate] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class MappingSuggestion:
    """Automatic column mapping suggestion for one standard field."""

    standard_field: str
    suggested_column_index: int | None
    confidence: float
    status: SuggestionStatus
    candidate_columns: tuple[tuple[int, float], ...] = ()
    reason: str = ""


@dataclass(frozen=True, slots=True)
class ColumnMappingSelection:
    """User-selected or confirmed mapping between a standard field and an Excel column."""

    standard_field: str
    column_index: int | None
    excel_column: str = ""
    confirmed: bool = True


@dataclass(slots=True)
class MappingValidationResult:
    """Result of validating a full column mapping configuration."""

    is_valid: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    field_errors: dict[str, str] = field(default_factory=dict)
    unconfirmed_fields: list[str] = field(default_factory=list)


@dataclass(slots=True)
class NormalizedRowResult:
    """Normalized inventory record produced from one Excel data row."""

    excel_row_number: int
    data: dict[str, Any]
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def is_valid(self) -> bool:
        """Return True when the normalized row has no blocking validation errors."""
        return len(self.errors) == 0


@dataclass(frozen=True, slots=True)
class InventorySourceRecord:
    """Persisted Excel source configuration from SQLite."""

    id: int
    source_name: str
    file_path: str
    worksheet_name: str
    header_row: int
    created_at: str
    updated_at: str
    last_sync_at: str | None
    status: str


@dataclass(frozen=True, slots=True)
class SourceColumnMappingRecord:
    """Persisted column-to-standard-field mapping from SQLite."""

    id: int
    source_id: int
    standard_field: str
    excel_column: str
    column_index: int
    created_at: str
    updated_at: str


@dataclass(frozen=True, slots=True)
class ActivityLogRecord:
    """Persisted local activity log entry shown in the dashboard."""

    id: int
    source_id: int | None
    activity: str
    details: str
    records_label: str
    status: ActivityStatus
    created_at: str


@dataclass(frozen=True, slots=True)
class LocalProductRecord:
    """Locally recognized product scoped to a company/shop."""

    id: int
    internal_product_id: str
    company_id: str
    remote_item_id: str | None
    product_name: str
    sku: str
    brand: str
    unit: str
    barcode: str
    last_quantity: float | None
    last_selling_price: float | None
    created_at: str
    updated_at: str


@dataclass(frozen=True, slots=True)
class SourceProductMappingRecord:
    """Links an Excel source product identity key to a local_products record."""

    id: int
    source_id: int
    local_product_id: int
    external_sku: str
    external_product_key: str
    last_seen_row: int | None
    last_seen_at: str
    created_at: str
    updated_at: str


@dataclass(frozen=True, slots=True)
class MatchCandidate:
    """Potential existing product match requiring user confirmation."""

    local_product_id: int
    internal_product_id: str
    product_name: str
    sku: str
    brand: str
    unit: str
    score: float
    reason: str


@dataclass(slots=True)
class ProductMatchResult:
    """Matching & sync decision for a single normalized Excel row."""

    excel_row_number: int
    normalized_data: dict[str, Any]
    external_product_key: str
    status: MatchStatus
    match_reason: str
    matched_product: LocalProductRecord | None = None
    assigned_internal_id: str | None = None
    candidates: list[MatchCandidate] = field(default_factory=list)
    sync_action: SyncAction = "create"
    validation_errors: list[str] = field(default_factory=list)
    validation_warnings: list[str] = field(default_factory=list)
    is_duplicate_in_sheet: bool = False


@dataclass(slots=True)
class MatchSummary:
    """Aggregate summary of product matching across a worksheet."""

    total_rows: int
    valid_rows: int
    new_count: int
    existing_count: int
    uncertain_count: int
    invalid_count: int
    skipped_count: int
    duplicate_row_count: int
    missing_from_excel: list[LocalProductRecord] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class AuthSessionRecord:
    """Persisted non-secret metadata of the last authenticated shop session."""

    id: int
    user_id: str
    user_name: str
    identifier: str
    auth_method: str
    shop_id: str
    shop_name: str
    shop_role: str
    base_url: str
    is_preview_mode: bool
    updated_at: str
