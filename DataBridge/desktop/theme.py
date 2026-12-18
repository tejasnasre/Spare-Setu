"""High-contrast Pure-Light Amber Minimal theme (aligned with app/src/theme/colors.ts)."""

from __future__ import annotations

from PySide6.QtGui import QColor
from PySide6.QtWidgets import QGraphicsDropShadowEffect, QWidget

PALETTE = {
    "background": "#ffffff",
    "canvas": "#eef1f5",
    "surface": "#ffffff",
    "border": "#d5dbe3",
    "border_subtle": "#e5e7eb",
    "foreground": "#171717",
    "body": "#262626",
    "muted": "#4b5563",
    "field_bg": "#f3f4f6",
    "accent": "#f59e0a",
    "accent_hover": "#d97706",
    "accent_soft": "#fef3c7",
    "accent_border": "#f59e0a",
    "accent_fg": "#000000",
    "success": "#16865b",
    "success_soft": "#e6f7ef",
    "success_fg": "#002d18",
    "warning": "#b45309",
    "warning_soft": "#fef3c7",
    "warning_fg": "#402900",
    "danger": "#dc2626",
    "danger_soft": "#fee2e2",
    "danger_fg": "#7f1d1d",
    "excel_green": "#16804f",
    "excel_soft": "#e6f7ef",
}


def apply_card_shadow(widget: QWidget) -> None:
    """Apply a crisp subtle elevation shadow to a card container."""
    shadow = QGraphicsDropShadowEffect(widget)
    shadow.setBlurRadius(16)
    shadow.setOffset(0, 3)
    shadow.setColor(QColor(15, 23, 42, 18))
    widget.setGraphicsEffect(shadow)


APP_STYLESHEET = """
QMainWindow, QWidget {
    color: #262626;
    font-family: "Segoe UI", Arial, sans-serif;
    font-size: 13px;
}
#MainArea {
    background-color: #eef1f5;
}
#Sidebar {
    background-color: #ffffff;
    border-right: 1px solid #d5dbe3;
}
#BrandTitle {
    font-size: 17px;
    font-weight: 700;
    color: #171717;
}
#BrandMark {
    background-color: #f59e0a;
    color: #000000;
    border-radius: 9px;
}
#WorkspaceBox {
    background-color: #f3f4f6;
    border: 1px solid #d5dbe3;
    border-radius: 10px;
}
#WorkspaceCaption {
    color: #4b5563;
    font-size: 10px;
    font-weight: 700;
}
#NavSectionLabel {
    color: #4b5563;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1px;
    padding-left: 8px;
}
QPushButton#NavButton {
    background-color: transparent;
    border: none;
    border-left: 3px solid transparent;
    border-radius: 8px;
    color: #374151;
    font-size: 13px;
    font-weight: 600;
    padding: 9px 12px;
    text-align: left;
}
QPushButton#NavButton:hover {
    background-color: #f3f4f6;
    color: #171717;
}
QPushButton#NavButton[active="true"] {
    background-color: #fef3c7;
    border-left: 3px solid #f59e0a;
    color: #171717;
    font-weight: 700;
}
#SoonBadge {
    background-color: #f3f4f6;
    color: #4b5563;
    border: 1px solid #d5dbe3;
    border-radius: 5px;
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
}
#SidebarFooter {
    border-top: 1px solid #d5dbe3;
}
#AvatarBadge {
    background-color: #fef3c7;
    color: #78350f;
    border: 1px solid #f59e0a;
    border-radius: 16px;
    font-size: 11px;
    font-weight: 700;
}
#Topbar {
    background-color: #ffffff;
    border-bottom: 1px solid #d5dbe3;
}
#BreadcrumbMuted {
    color: #4b5563;
    font-size: 12px;
}
#BreadcrumbCurrent {
    color: #171717;
    font-size: 12px;
    font-weight: 700;
}
QPushButton#IconButton {
    background-color: #f9fafb;
    border: 1px solid #d5dbe3;
    border-radius: 9px;
    color: #374151;
    padding: 0px;
}
QPushButton#IconButton:hover {
    background-color: #fef3c7;
    border-color: #f59e0a;
}
#PageTitle {
    font-size: 24px;
    font-weight: 700;
    color: #171717;
}
#PageSubtitle {
    font-size: 13px;
    color: #4b5563;
}
#SectionTitle {
    font-size: 14px;
    font-weight: 700;
    color: #171717;
}
#MutedText {
    color: #4b5563;
    font-size: 12px;
}
#Card, #FileCard, #MetricCard {
    background-color: #ffffff;
    border: 1px solid #d5dbe3;
    border-radius: 13px;
}
#HelpBox {
    background-color: #fffbeb;
    border: 1px solid #f59e0a;
    border-radius: 12px;
}
#ExcelIcon {
    background-color: #e6f7ef;
    border: 1px solid #a7f3d0;
    border-radius: 10px;
}
#IconChipSlate {
    background-color: #f3f4f6;
    border: 1px solid #d5dbe3;
    border-radius: 8px;
}
#IconChipAmber {
    background-color: #fef3c7;
    border: 1px solid #fde68a;
    border-radius: 8px;
}
#IconChipGreen {
    background-color: #e6f7ef;
    border: 1px solid #a7f3d0;
    border-radius: 8px;
}
#IconChipRed {
    background-color: #fee2e2;
    border: 1px solid #fecaca;
    border-radius: 8px;
}
#MetricTitle {
    color: #4b5563;
    font-size: 12px;
    font-weight: 600;
}
#MetricNumber {
    color: #171717;
    font-size: 24px;
    font-weight: 700;
}
#MetricNote {
    color: #4b5563;
    font-size: 11px;
}
#MetricNoteGood {
    color: #16865b;
    font-size: 11px;
    font-weight: 700;
}
#MetricNoteWarn {
    color: #b45309;
    font-size: 11px;
    font-weight: 700;
}
QProgressBar#AmberProgress {
    background-color: #e5e7eb;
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
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    color: #171717;
    padding: 5px 10px;
    min-height: 24px;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus {
    border: 1.5px solid #f59e0a;
}
QPushButton {
    background-color: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    color: #171717;
    padding: 7px 13px;
    font-size: 12px;
    font-weight: 600;
}
QPushButton:hover {
    background-color: #f3f4f6;
    border-color: #9ca3af;
}
QPushButton:disabled {
    color: #9ca3af;
    background-color: #f9fafb;
    border-color: #e5e7eb;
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
    border-color: #fcd34d;
    color: #6b7280;
}
QPushButton#DarkButton {
    background-color: #171717;
    border: 1px solid #171717;
    color: #ffffff;
    font-weight: 600;
}
QPushButton#DarkButton:hover {
    background-color: #262626;
}
QPushButton#ViewTabButton {
    background-color: transparent;
    border: 1px solid transparent;
    border-radius: 7px;
    color: #4b5563;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
QPushButton#ViewTabButton:hover {
    background-color: #f3f4f6;
    color: #171717;
}
QPushButton#ViewTabButton[selected="true"] {
    background-color: #fef3c7;
    border-color: #f59e0a;
    color: #171717;
    font-weight: 700;
}
QPushButton#FilterPill {
    background-color: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 7px;
    color: #4b5563;
    padding: 5px 10px;
    font-size: 11px;
    font-weight: 600;
}
QPushButton#FilterPill:hover {
    background-color: #f3f4f6;
    color: #171717;
}
QPushButton#FilterPill[selected="true"] {
    background-color: #171717;
    border-color: #171717;
    color: #ffffff;
}
QPushButton#DotsButton {
    background-color: #f9fafb;
    border: 1px solid #d5dbe3;
    border-radius: 7px;
    color: #374151;
    padding: 4px;
}
QPushButton#DotsButton:hover {
    background-color: #f3f4f6;
    border-color: #9ca3af;
}
QPushButton#DotsButton::menu-indicator {
    image: none;
    width: 0px;
}
QPushButton#ConfirmPillButton {
    background-color: #fef3c7;
    color: #402900;
    border: 1px solid #f59e0a;
    border-radius: 6px;
    padding: 3px 10px;
    font-size: 11px;
    font-weight: 700;
}
QPushButton#ConfirmPillButton:hover {
    background-color: #fde68a;
}
#RequiredPill {
    background-color: #fee2e2;
    color: #991b1b;
    border: 1px solid #fca5a5;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 700;
}
#OptionalPill {
    background-color: #f3f4f6;
    color: #374151;
    border: 1px solid #d5dbe3;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 600;
}
#InfoPill {
    background-color: #fef3c7;
    color: #402900;
    border: 1px solid #f59e0a;
    border-radius: 12px;
    padding: 4px 11px;
    font-size: 11px;
    font-weight: 700;
}
#SyncStatusSuccess {
    background-color: #e6f7ef;
    color: #002d18;
    border: 1px solid #6ee7b7;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 700;
}
#SyncStatusWarn {
    background-color: #fef3c7;
    color: #402900;
    border: 1px solid #f59e0a;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 700;
}
#SyncStatusIdle {
    background-color: #ffffff;
    color: #4b5563;
    border: 1px solid #cbd5e1;
    border-radius: 14px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
}
#ErrorBanner {
    background-color: #fee2e2;
    color: #7f1d1d;
    border: 1px solid #fca5a5;
    border-radius: 8px;
    padding: 9px 12px;
    font-weight: 600;
}
#WarningBanner {
    background-color: #fef3c7;
    color: #402900;
    border: 1px solid #f59e0a;
    border-radius: 8px;
    padding: 9px 12px;
}
#SuccessBanner {
    background-color: #e6f7ef;
    color: #002d18;
    border: 1px solid #6ee7b7;
    border-radius: 8px;
    padding: 9px 12px;
    font-weight: 600;
}
QTableWidget {
    background-color: #ffffff;
    border: none;
    gridline-color: #e5e7eb;
    selection-background-color: #fef3c7;
    selection-color: #171717;
}
QHeaderView::section {
    background-color: #f3f4f6;
    color: #374151;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 9px 10px;
    border: none;
    border-bottom: 1px solid #d5dbe3;
    border-right: 1px solid #e5e7eb;
}
QMenu {
    background-color: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 9px;
    padding: 5px;
}
QMenu::item {
    padding: 7px 14px;
    border-radius: 6px;
    color: #171717;
    font-size: 12px;
}
QMenu::item:selected {
    background-color: #fef3c7;
}
#ToastBanner {
    background-color: #171717;
    color: #ffffff;
    border: 1px solid #404040;
    border-radius: 9px;
    padding: 10px 16px;
    font-size: 12px;
    font-weight: 600;
}
"""
