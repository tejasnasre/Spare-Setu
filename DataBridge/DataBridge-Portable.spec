# -*- mode: python ; coding: utf-8 -*-


a = Analysis(
    ['D:/Projects/Spare-Setu/DataBridge/app.py'],
    pathex=[],
    binaries=[],
    datas=[('D:/Projects/Spare-Setu/DataBridge/samples/1_standard_spares_with_sku.xlsx', 'samples'), ('D:/Projects/Spare-Setu/DataBridge/samples/2_no_sku_ambiguous_headers.xlsx', 'samples')],
    hiddenimports=['openpyxl.cell._writer'],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['PySide6.QtWebEngineCore', 'PySide6.QtWebEngineWidgets', 'PySide6.QtWebEngineQuick', 'PySide6.QtPdf', 'PySide6.QtQml', 'PySide6.QtQuick', 'PySide6.Qt3DCore', 'PySide6.Qt3DRender', 'PySide6.QtMultimedia', 'PySide6.QtCharts', 'PySide6.QtSql', 'pytest', 'tkinter'],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='DataBridge-Portable',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['D:/Projects/Spare-Setu/DataBridge/assets/databridge.ico'],
)
