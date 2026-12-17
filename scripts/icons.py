import struct
import zlib
from pathlib import Path

NAVY = (30, 58, 95, 255)
WHITE = (255, 255, 255, 255)


def write_png(path: Path, size: int, paint):
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            raw.extend(paint(x, y, size))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def paint(inset: float):
    def pixel(x: int, y: int, size: int):
        cx = (size - 1) / 2
        cy = (size - 1) / 2
        dx = x - cx
        dy = y - cy
        dist = (dx * dx + dy * dy) ** 0.5
        face = size * (0.5 - inset) * 0.72
        if dist > face:
            return NAVY
        hour = abs(dx + dy * 0.55) < size * 0.028 and -face * 0.45 < dy < size * 0.03 and dx < size * 0.08
        minute = abs(dx) < size * 0.028 and -face * 0.62 < dy < size * 0.04
        if hour or minute:
            return NAVY
        return WHITE

    return pixel


out = Path("public/icons")
out.mkdir(parents=True, exist_ok=True)
write_png(out / "icon-192.png", 192, paint(0.12))
write_png(out / "icon-512.png", 512, paint(0.12))
write_png(out / "icon-maskable-512.png", 512, paint(0.28))
write_png(out / "apple-touch-icon.png", 180, paint(0.12))
