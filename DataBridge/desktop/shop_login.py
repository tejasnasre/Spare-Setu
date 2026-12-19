"""Mandatory Shop Login Gate UI wired to Spare Setu Better Auth."""

from __future__ import annotations

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QComboBox,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QSizePolicy,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from config.settings import (
    DEFAULT_API_BASE_URL,
    get_active_env,
    get_api_base_url,
    get_env_urls,
)
from desktop.icons import make_svg_icon, make_svg_pixmap
from desktop.theme import apply_card_shadow
from services.api_client import ApiError
from services.auth_service import (
    AuthService,
    AuthSessionState,
    AuthValidationError,
)


class ShopLoginWidget(QWidget):
    """Gate screen requiring live Spare Setu shop sign-in and active business selection."""

    login_completed = Signal(object)

    def __init__(
        self, auth_service: AuthService, parent: QWidget | None = None
    ) -> None:
        super().__init__(parent)
        self._auth = auth_service
        self._active_method: str = "phone_otp"
        self._pending_session: AuthSessionState | None = None
        self._build_ui()

    def _build_ui(self) -> None:
        self.setObjectName("MainArea")
        outer = QVBoxLayout(self)
        outer.setContentsMargins(32, 32, 32, 32)
        outer.setAlignment(Qt.AlignmentFlag.AlignCenter)

        card = QFrame()
        card.setObjectName("Card")
        card.setFixedWidth(520)
        card.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Maximum)
        apply_card_shadow(card)
        card_layout = QVBoxLayout(card)
        card_layout.setContentsMargins(28, 26, 28, 26)
        card_layout.setSpacing(14)

        # Brand Header
        brand_row = QHBoxLayout()
        brand_row.setSpacing(12)
        mark = QLabel()
        mark.setObjectName("BrandMark")
        mark.setFixedSize(40, 40)
        mark.setAlignment(Qt.AlignmentFlag.AlignCenter)
        mark.setPixmap(make_svg_pixmap("brand", "#000000", 21))

        brand_text = QVBoxLayout()
        brand_text.setSpacing(2)
        title = QLabel("Connect your Spare Setu shop")
        title.setStyleSheet("font-size: 19px; font-weight: 700; color: #171717;")
        sub = QLabel(
            "Sign in with your Spare Setu shop account to sync inventory directly to your business."
        )
        sub.setObjectName("MutedText")
        sub.setWordWrap(True)
        brand_text.addWidget(title)
        brand_text.addWidget(sub)
        brand_row.addWidget(mark)
        brand_row.addLayout(brand_text, 1)
        card_layout.addLayout(brand_row)

        # Error / Info banners
        self.error_banner = QLabel()
        self.error_banner.setObjectName("ErrorBanner")
        self.error_banner.setWordWrap(True)
        self.error_banner.setVisible(False)
        card_layout.addWidget(self.error_banner)

        self.info_banner = QLabel()
        self.info_banner.setObjectName("SuccessBanner")
        self.info_banner.setWordWrap(True)
        self.info_banner.setVisible(False)
        card_layout.addWidget(self.info_banner)

        # Step Stack: Page 0 = Auth Credentials, Page 1 = Shop Picker
        self.step_stack = QStackedWidget()

        # ---------------- PAGE 0: AUTHENTICATION ----------------
        auth_page = QWidget()
        auth_layout = QVBoxLayout(auth_page)
        auth_layout.setContentsMargins(0, 0, 0, 0)
        auth_layout.setSpacing(12)

        # Environment selector + Server base URL rows
        env_urls = get_env_urls()
        current_base = (self._auth.base_url or DEFAULT_API_BASE_URL).strip().rstrip("/")

        env_row = QHBoxLayout()
        env_lbl = QLabel("Env:")
        env_lbl.setObjectName("MutedText")
        env_lbl.setFixedWidth(55)
        self.env_combo = QComboBox()
        self.env_combo.addItem("Development (Local)", "development")
        self.env_combo.addItem("Production (Hosted)", "production")
        if current_base == env_urls["production"]:
            initial_env = "production"
        elif current_base == env_urls["development"]:
            initial_env = "development"
        else:
            initial_env = get_active_env()
        idx = self.env_combo.findData(initial_env)
        if idx >= 0:
            self.env_combo.setCurrentIndex(idx)
        self.env_combo.currentIndexChanged.connect(self._on_env_changed)
        env_row.addWidget(env_lbl)
        env_row.addWidget(self.env_combo, 1)
        auth_layout.addLayout(env_row)

        url_row = QHBoxLayout()
        url_lbl = QLabel("Server:")
        url_lbl.setObjectName("MutedText")
        url_lbl.setFixedWidth(55)
        self.base_url_edit = QLineEdit(current_base)
        self.base_url_edit.setPlaceholderText("https://spare-setu-703291f54fc9.herokuapp.com")
        url_row.addWidget(url_lbl)
        url_row.addWidget(self.base_url_edit, 1)
        auth_layout.addLayout(url_row)

        # Auth method tabs
        tabs_row = QHBoxLayout()
        tabs_row.setSpacing(6)
        self.tab_phone_btn = QPushButton("Phone OTP")
        self.tab_phone_btn.setObjectName("ViewTabButton")
        self.tab_phone_btn.setIcon(make_svg_icon("phone", "#171717", 14))
        self.tab_phone_btn.setProperty("selected", True)
        self.tab_phone_btn.clicked.connect(lambda: self.select_auth_method("phone_otp"))

        self.tab_email_otp_btn = QPushButton("Email OTP")
        self.tab_email_otp_btn.setObjectName("ViewTabButton")
        self.tab_email_otp_btn.setIcon(make_svg_icon("mail", "#4b5563", 14))
        self.tab_email_otp_btn.setProperty("selected", False)
        self.tab_email_otp_btn.clicked.connect(
            lambda: self.select_auth_method("email_otp")
        )

        self.tab_password_btn = QPushButton("Password")
        self.tab_password_btn.setObjectName("ViewTabButton")
        self.tab_password_btn.setIcon(make_svg_icon("key", "#4b5563", 14))
        self.tab_password_btn.setProperty("selected", False)
        self.tab_password_btn.clicked.connect(
            lambda: self.select_auth_method("password")
        )

        tabs_row.addWidget(self.tab_phone_btn, 1)
        tabs_row.addWidget(self.tab_email_otp_btn, 1)
        tabs_row.addWidget(self.tab_password_btn, 1)
        auth_layout.addLayout(tabs_row)

        self.method_stack = QStackedWidget()

        # Method 0: Phone OTP
        phone_page = QWidget()
        p_layout = QVBoxLayout(phone_page)
        p_layout.setContentsMargins(0, 4, 0, 0)
        p_layout.setSpacing(8)
        p_layout.addWidget(QLabel("Mobile Number (+91 Indian mobile)"))
        phone_input_row = QHBoxLayout()
        phone_input_row.setSpacing(8)
        self.phone_edit = QLineEdit()
        self.phone_edit.setPlaceholderText("+919876543210 or 9876543210")
        self.send_phone_otp_btn = QPushButton("Send OTP")
        self.send_phone_otp_btn.clicked.connect(self._on_send_phone_otp)
        phone_input_row.addWidget(self.phone_edit, 1)
        phone_input_row.addWidget(self.send_phone_otp_btn)
        p_layout.addLayout(phone_input_row)
        p_layout.addWidget(QLabel("6-Digit OTP Code"))
        self.phone_otp_edit = QLineEdit()
        self.phone_otp_edit.setPlaceholderText("Enter 6-digit SMS code")
        self.phone_otp_edit.setMaxLength(6)
        p_layout.addWidget(self.phone_otp_edit)
        p_layout.addStretch(1)

        # Method 1: Email OTP
        email_otp_page = QWidget()
        eo_layout = QVBoxLayout(email_otp_page)
        eo_layout.setContentsMargins(0, 4, 0, 0)
        eo_layout.setSpacing(8)
        eo_layout.addWidget(QLabel("Registered Email Address"))
        eo_input_row = QHBoxLayout()
        eo_input_row.setSpacing(8)
        self.email_otp_addr_edit = QLineEdit()
        self.email_otp_addr_edit.setPlaceholderText("owner@shop.in")
        self.send_email_otp_btn = QPushButton("Send OTP")
        self.send_email_otp_btn.clicked.connect(self._on_send_email_otp)
        eo_input_row.addWidget(self.email_otp_addr_edit, 1)
        eo_input_row.addWidget(self.send_email_otp_btn)
        eo_layout.addLayout(eo_input_row)
        eo_layout.addWidget(QLabel("6-Digit Email Code"))
        self.email_otp_code_edit = QLineEdit()
        self.email_otp_code_edit.setPlaceholderText("Enter 6-digit email code")
        self.email_otp_code_edit.setMaxLength(6)
        eo_layout.addWidget(self.email_otp_code_edit)
        eo_layout.addStretch(1)

        # Method 2: Email + Password
        pwd_page = QWidget()
        pw_layout = QVBoxLayout(pwd_page)
        pw_layout.setContentsMargins(0, 4, 0, 0)
        pw_layout.setSpacing(8)
        pw_layout.addWidget(QLabel("Email Address"))
        self.pwd_email_edit = QLineEdit()
        self.pwd_email_edit.setPlaceholderText("owner@shop.in")
        pw_layout.addWidget(self.pwd_email_edit)
        pw_layout.addWidget(QLabel("Password (min 10 characters)"))
        self.pwd_edit = QLineEdit()
        self.pwd_edit.setEchoMode(QLineEdit.EchoMode.Password)
        self.pwd_edit.setPlaceholderText("••••••••••")
        pw_layout.addWidget(self.pwd_edit)
        pw_layout.addStretch(1)

        self.method_stack.addWidget(phone_page)
        self.method_stack.addWidget(email_otp_page)
        self.method_stack.addWidget(pwd_page)
        auth_layout.addWidget(self.method_stack)

        self.signin_button = QPushButton("Sign In && Continue")
        self.signin_button.setObjectName("PrimaryButton")
        self.signin_button.setIcon(make_svg_icon("login", "#000000", 15))
        self.signin_button.setMinimumHeight(38)
        self.signin_button.clicked.connect(self._on_sign_in_clicked)
        auth_layout.addSpacing(4)
        auth_layout.addWidget(self.signin_button)

        # ---------------- PAGE 1: SHOP PICKER ----------------
        shop_page = QWidget()
        sp_layout = QVBoxLayout(shop_page)
        sp_layout.setContentsMargins(0, 4, 0, 0)
        sp_layout.setSpacing(12)

        sp_head = QHBoxLayout()
        sp_icon = QLabel()
        sp_icon.setObjectName("IconChipGreen")
        sp_icon.setFixedSize(32, 32)
        sp_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        sp_icon.setPixmap(make_svg_pixmap("store", "#16865b", 16))
        self.signed_user_label = QLabel("Signed in")
        self.signed_user_label.setStyleSheet("font-weight: 700; color: #171717;")
        sp_head.addWidget(sp_icon)
        sp_head.addWidget(self.signed_user_label, 1)
        sp_layout.addLayout(sp_head)

        sp_layout.addWidget(QLabel("Select Active Shop (X-Organization-Id)"))
        self.shop_combo = QComboBox()
        self.shop_combo.setMinimumHeight(34)
        sp_layout.addWidget(self.shop_combo)

        sp_actions = QHBoxLayout()
        self.back_to_login_btn = QPushButton("Back")
        self.back_to_login_btn.setIcon(make_svg_icon("arrow_left", "#171717", 14))
        self.back_to_login_btn.clicked.connect(self._on_back_to_auth)
        self.enter_workspace_btn = QPushButton("Enter Shop Workspace")
        self.enter_workspace_btn.setObjectName("PrimaryButton")
        self.enter_workspace_btn.setIcon(make_svg_icon("arrow_right", "#000000", 14))
        self.enter_workspace_btn.setMinimumHeight(36)
        self.enter_workspace_btn.clicked.connect(self._on_confirm_shop)
        sp_actions.addWidget(self.back_to_login_btn)
        sp_actions.addWidget(self.enter_workspace_btn, 1)
        sp_layout.addLayout(sp_actions)

        self.step_stack.addWidget(auth_page)
        self.step_stack.addWidget(shop_page)
        card_layout.addWidget(self.step_stack)

        outer.addWidget(card)

    def reset_view(self) -> None:
        """Reset to the initial credential entry page on sign-out."""
        self.error_banner.setVisible(False)
        self.info_banner.setVisible(False)
        self._pending_session = None
        self.step_stack.setCurrentIndex(0)

    def show_connection_warning(self, message: str) -> None:
        """Display a server connectivity error banner on the login screen."""
        self._show_error(message)

    def select_auth_method(self, method: str) -> None:
        """Switch between 'phone_otp', 'email_otp', and 'password'."""
        self._active_method = method
        self.error_banner.setVisible(False)
        self.info_banner.setVisible(False)

        tab_map = {
            "phone_otp": (0, self.tab_phone_btn, "phone"),
            "email_otp": (1, self.tab_email_otp_btn, "mail"),
            "password": (2, self.tab_password_btn, "key"),
        }
        idx, active_btn, _ = tab_map[method]
        self.method_stack.setCurrentIndex(idx)
        for key, (_i, btn, icon_name) in tab_map.items():
            sel = key == method
            btn.setProperty("selected", sel)
            btn.setIcon(make_svg_icon(icon_name, "#171717" if sel else "#4b5563", 14))
            btn.style().unpolish(btn)
            btn.style().polish(btn)

    def _show_error(self, msg: str) -> None:
        self.info_banner.setVisible(False)
        self.error_banner.setText(msg)
        self.error_banner.setVisible(True)

    def _show_info(self, msg: str) -> None:
        self.error_banner.setVisible(False)
        self.info_banner.setText(msg)
        self.info_banner.setVisible(True)

    def _on_env_changed(self) -> None:
        env_key = str(self.env_combo.currentData() or "development")
        target_url = get_api_base_url(env_key)
        self.base_url_edit.setText(target_url)
        self._auth.base_url = target_url

    def _apply_server_url(self) -> None:
        url = self.base_url_edit.text().strip().rstrip("/") or get_api_base_url()
        self._auth.base_url = url

    def _on_send_phone_otp(self) -> None:
        self._apply_server_url()
        self.send_phone_otp_btn.setEnabled(False)
        try:
            normalized = self._auth.request_phone_otp(self.phone_edit.text())
        except (AuthValidationError, ApiError) as exc:
            self._show_error(str(exc))
            return
        finally:
            self.send_phone_otp_btn.setEnabled(True)
        self.phone_edit.setText(normalized)
        self._show_info(f"OTP sent to {normalized}. Enter the 6-digit code.")

    def _on_send_email_otp(self) -> None:
        self._apply_server_url()
        self.send_email_otp_btn.setEnabled(False)
        try:
            email = self._auth.request_email_otp(self.email_otp_addr_edit.text())
        except (AuthValidationError, ApiError) as exc:
            self._show_error(str(exc))
            return
        finally:
            self.send_email_otp_btn.setEnabled(True)
        self.email_otp_addr_edit.setText(email)
        self._show_info(f"OTP sent to {email}. Check your inbox (or Mailpit in dev).")

    def _on_sign_in_clicked(self) -> None:
        self.error_banner.setVisible(False)
        self._apply_server_url()
        self.signin_button.setEnabled(False)
        try:
            if self._active_method == "phone_otp":
                session = self._auth.verify_phone_otp(
                    self.phone_edit.text(), self.phone_otp_edit.text()
                )
            elif self._active_method == "email_otp":
                session = self._auth.verify_email_otp(
                    self.email_otp_addr_edit.text(), self.email_otp_code_edit.text()
                )
            else:
                session = self._auth.sign_in_with_password(
                    self.pwd_email_edit.text(), self.pwd_edit.text()
                )
        except (AuthValidationError, ApiError) as exc:
            self._show_error(str(exc))
            return
        finally:
            self.signin_button.setEnabled(True)

        self._pending_session = session
        self.signed_user_label.setText(
            f"Signed in as {session.user_name} ({session.identifier})"
        )
        self.shop_combo.clear()
        for shop in session.businesses:
            kyb = shop.verification_status
            if not shop.profile_complete:
                kyb = "profile incomplete"
            label = f"{shop.name}  ·  {shop.role} ({kyb})"
            self.shop_combo.addItem(label, userData=shop.organization_id)
        self._show_info("Authenticated with Spare Setu. Choose a shop to continue.")
        self.step_stack.setCurrentIndex(1)

    def _on_back_to_auth(self) -> None:
        self.info_banner.setVisible(False)
        self.error_banner.setVisible(False)
        self.step_stack.setCurrentIndex(0)

    def _on_confirm_shop(self) -> None:
        org_id = self.shop_combo.currentData()
        if not org_id or self._pending_session is None:
            self._show_error("Select a shop to continue.")
            return
        self.enter_workspace_btn.setEnabled(False)
        try:
            self._auth.select_active_shop(str(org_id))
        except (AuthValidationError, ApiError) as exc:
            self._show_error(str(exc))
            return
        finally:
            self.enter_workspace_btn.setEnabled(True)
        self.login_completed.emit(self._auth.current_session)
