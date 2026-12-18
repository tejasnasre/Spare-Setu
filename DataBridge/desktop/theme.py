"""Pure-light Amber Minimal theme tokens (aligned with app/src/theme/colors.ts)."""

from __future__ import annotations

PALETTE = {
    "background": "#ffffff",
    "canvas": "#f9fafb",
    "surface": "#ffffff",
    "border": "#e5e7eb",
    "border_strong": "#d1d5db",
    "foreground": "#262626",
    "muted": "#6b7280",
    "field_bg": "#f3f4f6",
    "accent": "#f59e0a",
    "accent_hover": "#d97706",
    "accent_soft": "#fef3c7",
    "accent_fg": "#000000",
    "success": "#2dc08e",
    "success_soft": "#eaf9f3",
    "success_fg": "#002d18",
    "warning": "#dbb155",
    "warning_soft": "#fef8e7",
    "warning_fg": "#402900",
    "danger": "#ef4445",
    "danger_soft": "#fef2f2",
    "danger_fg": "#991b1b",
    "excel_green": "#16804f",
    "excel_soft": "#e9f5ee",
    "help_bg": "#fffbeb",
    "help_border": "#fde68a",
}

APP_STYLESHEET = """
QMainWindow, QWidget {
    color: #262626;
    font-family: "Segoe UI", Arial, sans-serif;
    font-size: 13px;
}
#MainArea {
    background-color: #f9fafb;
}
#Sidebar {
    background-color: #ffffff;
    border-right: 1px solid #e5e7eb;
}
#BrandTitle {
    font-size: 17px;
    font-weight: 700;
    color: #262626;
}
#BrandMark {
    background-color: #f59e0a;
    color: #000000;
    border-radius: 9px;
    font-size: 15px;
    font-weight: 800;
}
#WorkspaceBox {
    background-color: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 10px;
}
#WorkspaceCaption {
    color: #6b7280;
    font-size: 10px;
    font-weight: 700;
}
#NavSectionLabel {
    color: #6b7280;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1px;
    padding-left: 8px;
}
QPushButton#NavButton {
    background-color: transparent;
    border: none;
    border-radius: 8px;
    color: #4b5563;
    font-size: 13px;
    font-weight: 500;
    padding: 9px 12px;
    text-align: left;
}
QPushButton#NavButton:hover {
    background-color: #f3f4f6;
    color: #262626;
}
QPushButton#NavButton[active="true"] {
    background-color: #fef3c7;
    color: #262626;
    font-weight: 700;
}
#SoonBadge {
    background-color: #f3f4f6;
    color: #6b7280;
    border: 1px solid #e5e7eb;
    border-radius: 5px;
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
}
#SidebarFooter {
    border-top: 1px solid #e5e7eb;
}
#AvatarBadge {
    background-color: #fef3c7;
    color: #92400e;
    border: 1px solid #fde68a;
    border-radius: 16px;
    font-size: 11px;
    font-weight: 700;
}
#Topbar {
    background-color: #f9fafb;
    border-bottom: 1px solid #e5e7eb;
}
#BreadcrumbMuted {
    color: #6b7280;
    font-size: 12px;
}
#BreadcrumbCurrent {
    color: #262626;
    font-size: 12px;
    font-weight: 600;
}
QPushButton#IconButton {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 9px;
    color: #6b7280;
    font-size: 14px;
    padding: 0px;
}
QPushButton#IconButton:hover {
    background-color: #f3f4f6;
    color: #262626;
}
#PageTitle {
    font-size: 23px;
    font-weight: 700;
    color: #262626;
}
#PageSubtitle {
    font-size: 13px;
    color: #6b7280;
}
#SectionTitle {
    font-size: 14px;
    font-weight: 700;
    color: #262626;
}
#MutedText {
    color: #6b7280;
    font-size: 12px;
}
#Card, #FileCard, #MetricCard {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 13px;
}
#HelpBox {
    background-color: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: 12px;
}
#ExcelIcon {
    background-color: #e9f5ee;
    color: #16804f;
    border-radius: 9px;
    font-size: 20px;
    font-weight: 700;
}
#MiniIcon {
    background-color: #f3f4f6;
    color: #6b7280;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 700;
}
#MetricTitle {
    color: #6b7280;
    font-size: 12px;
    font-weight: 500;
}
#MetricNumber {
    color: #262626;
    font-size: 24px;
    font-weight: 700;
}
#MetricNote {
    color: #6b7280;
    font-size: 11px;
}
#MetricNoteGood {
    color: #16865b;
    font-size: 11px;
    font-weight: 600;
}
#MetricNoteWarn {
    color: #92400e;
    font-size: 11px;
    font-weight: 600;
}
QProgressBar#AmberProgress {
    background-color: #f3f4f6;
    border: none;
    border-radius: 3px;
    max-height: 6px;
    min-height: 6px;
}
QProgressBar#AmberProgress::chunk {
    background-color: #f59e0a;
    border-radius: 3px;
}
QLineEdit, QComboBox, QSpinBox {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    color: #262626;
    padding: 5px 10px;
    min-height: 24px;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus {
    border-color: #f59e0a;
}
QPushButton {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    color: #262626;
    padding: 7px 13px;
    font-size: 12px;
    font-weight: 600;
}
QPushButton:hover {
    background-color: #f3f4f6;
}
QPushButton:disabled {
    color: #9ca3af;
    background-color: #f9fafb;
}
QPushButton#PrimaryButton {
    background-color: #f59e0a;
    border: 1px solid #d97706;
    color: #000000;
    font-weight: 700;
}
QPushButton#PrimaryButton:hover {
    background-color: #d97706;
}
QPushButton#PrimaryButton:disabled {
    background-color: #fde68a;
    border-color: #fde68a;
    color: #6b7280;
}
QPushButton#ViewTabButton {
    background-color: transparent;
    border: 1px solid transparent;
    border-radius: 7px;
    color: #6b7280;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
QPushButton#ViewTabButton:hover {
    background-color: #f3f4f6;
    color: #262626;
}
QPushButton#ViewTabButton[selected="true"] {
    background-color: #fef3c7;
    border-color: #fde68a;
    color: #262626;
}
QPushButton#FilterPill {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 7px;
    color: #6b7280;
    padding: 5px 10px;
    font-size: 11px;
    font-weight: 600;
}
QPushButton#FilterPill:hover {
    background-color: #f9fafb;
}
QPushButton#FilterPill[selected="true"] {
    background-color: #fef3c7;
    border-color: #f59e0a;
    color: #262626;
}
QPushButton#DotsButton {
    background-color: transparent;
    border: 1px solid transparent;
    border-radius: 7px;
    color: #6b7280;
    font-size: 16px;
    font-weight: 700;
    padding: 4px 9px;
}
QPushButton#DotsButton:hover {
    background-color: #f3f4f6;
    color: #262626;
}
QPushButton#DotsButton::menu-indicator {
    image: none;
    width: 0px;
}
QPushButton#ConfirmPillButton {
    background-color: #fef8e7;
    color: #402900;
    border: 1px solid #dbb155;
    border-radius: 6px;
    padding: 3px 10px;
    font-size: 11px;
    font-weight: 700;
}
QPushButton#ConfirmPillButton:hover {
    background-color: #fde68a;
}
#RequiredPill {
    background-color: #fef2f2;
    color: #991b1b;
    border: 1px solid #fecaca;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 700;
}
#OptionalPill {
    background-color: #f3f4f6;
    color: #4b5563;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 600;
}
#InfoPill {
    background-color: #fef3c7;
    color: #402900;
    border: 1px solid #fde68a;
    border-radius: 12px;
    padding: 5px 11px;
    font-size: 11px;
    font-weight: 700;
}
#SyncStatusSuccess {
    background-color: #eaf9f3;
    color: #002d18;
    border: 1px solid #a7f3d0;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
#SyncStatusWarn {
    background-color: #fef8e7;
    color: #402900;
    border: 1px solid #fde68a;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
#SyncStatusIdle {
    background-color: #f3f4f6;
    color: #6b7280;
    border: 1px solid #e5e7eb;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
#ErrorBanner {
    background-color: #fef2f2;
    color: #991b1b;
    border: 1px solid #fecaca;
    border-radius: 8px;
    padding: 9px 12px;
    font-weight: 600;
}
#WarningBanner {
    background-color: #fef8e7;
    color: #402900;
    border: 1px solid #fde68a;
    border-radius: 8px;
    padding: 9px 12px;
}
#SuccessBanner {
    background-color: #eaf9f3;
    color: #002d18;
    border: 1px solid #a7f3d0;
    border-radius: 8px;
    padding: 9px 12px;
    font-weight: 600;
}
QTableWidget {
    background-color: #ffffff;
    border: none;
    gridline-color: #f3f4f6;
    selection-background-color: #fef3c7;
    selection-color: #262626;
}
QTableWidget#BorderedTable {
    border: 1px solid #e5e7eb;
    border-radius: 8px;
}
QHeaderView::section {
    background-color: #f9fafb;
    color: #6b7280;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 9px 10px;
    border: none;
    border-bottom: 1px solid #e5e7eb;
    border-right: 1px solid #f3f4f6;
}
QMenu {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 9px;
    padding: 5px;
}
QMenu::item {
    padding: 7px 14px;
    border-radius: 6px;
    color: #262626;
    font-size: 12px;
}
QMenu::item:selected {
    background-color: #fef3c7;
}
#ToastBanner {
    background-color: #262626;
    color: #ffffff;
    border-radius: 9px;
    padding: 10px 16px;
    font-size: 12px;
    font-weight: 600;
}
"""
