"""Generate DataBridge's multi-resolution Windows .ico asset from SVG."""

from __future__ import annotations

from pathlib import Path
import struct

from PySide6.QtCore import QBuffer, QByteArray, QIODevice, Qt
from PySide6.QtGui import QGuiApplication, QImage, QPainter
from PySide6.QtSvg import QSvgRenderer

BRAND_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#18181b"/>
  <rect x="6" y="6" width="52" height="52" rx="11" fill="none" stroke="#f59e0b" stroke-opacity="0.35" stroke-width="2"/>
  <g fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <rect x="16" y="16" width="12" height="12" rx="2.5"/>
    <rect x="36" y="16" width="12" height="12" rx="2.5"/>
    <rect x="16" y="36" width="12" height="12" rx="2.5"/>
    <path d="M36 42h12M42 36v12"/>
  </g>
</svg>"""


def build_ico(output_path: Path, sizes: tuple[int, ...] = (16, 24, 32, 48, 64, 128, 256)) -> None:
    """Render BRAND_SVG at multiple PNG resolutions and write a Windows .ico file."""
    app = QGuiApplication.instance() or QGuiApplication([])
    assert app is not None

    renderer = QSvgRenderer(QByteArray(BRAND_SVG.encode("utf-8")))
    png_frames: list[tuple[int, bytes]] = []

    for size in sizes:
        img = QImage(size, size, QImage.Format.Format_ARGB32)
        img.fill(Qt.GlobalColor.transparent)
        painter = QPainter(img)
        renderer.render(painter)
        painter.end()

        buf = QBuffer()
        buf.open(QIODevice.OpenModeFlag.WriteOnly)
        img.save(buf, "PNG")
        png_frames.append((size, bytes(buf.data())))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    header = struct.pack("<HHH", 0, 1, len(png_frames))
    offset = 6 + 16 * len(png_frames)
    entries = bytearray()
    payload = bytearray()

    for size, data in png_frames:
        dim = 0 if size >= 256 else size
        entries.extend(
            struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        )
        payload.extend(data)
        offset += len(data)

    output_path.write_bytes(header + bytes(entries) + bytes(payload))


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "assets" / "databridge.ico"
    build_ico(out)
    print(f"Generated {out}")
