"""Recover the editor resources bundled in the checked-in Windows v0.8 release."""

import hashlib
import re
import struct
from pathlib import Path, PurePosixPath

MACOS = Path(__file__).resolve().parent
WINDOWS_BUILD = MACOS.parent / "Code2-Offline-Editor-v0.8-Livid.exe"
WINDOWS_SHA256 = "ccec4c84d74e0668c2adbe53d04bd69c6ba6d910b5304264b8061991ee8258f9"
EMBEDDED_FILE = struct.Struct("<QQQQ16s")
ICON_RESOURCES = (
    (b"icp4", 0x781090, 0x17C),  # 16 × 16
    (b"icp5", 0x7814BC, 0x318),  # 32 × 32
    (b"icp6", 0x781D28, 0x6B0),  # 64 × 64
    (b"ic07", 0x782400, 0xD22),  # 128 × 128
    (b"ic08", 0x78314C, 0x184B),  # 256 × 256
)


def pe_sections(image):
    pe = struct.unpack_from("<I", image, 60)[0]
    count = struct.unpack_from("<H", image, pe + 6)[0]
    optional_size = struct.unpack_from("<H", image, pe + 20)[0]
    base = struct.unpack_from("<Q", image, pe + 48)[0]
    sections = []
    header = pe + 24 + optional_size
    for index in range(count):
        _, rva, size, offset = struct.unpack_from("<IIII", image, header + index * 40 + 8)
        sections.append((base + rva, offset, size))
    return base, sections


def unpack_site(image, sections):
    def file_offset(address, length):
        for start, offset, size in sections:
            if start <= address and address + length <= start + size:
                return offset + address - start
        raise ValueError("Address falls outside the Windows executable sections")

    def file_entry(offset):
        if not 0 <= offset <= len(image) - EMBEDDED_FILE.size:
            return None
        name_address, name_size, data_address, data_size, expected_hash = EMBEDDED_FILE.unpack_from(image, offset)
        if not 5 <= name_size <= 300 or data_size > len(image):
            return None
        try:
            start = file_offset(name_address, name_size)
            name = image[start:start + name_size]
            if re.fullmatch(rb"site/[-\w. /]*", name) is None:
                return None
            if name.endswith(b"/"):
                return name.decode(), None
            start = file_offset(data_address, data_size)
        except ValueError:
            return None
        data = image[start:start + data_size]
        # Go 1.23 embed.FS stores the first 16 bytes of the inverted SHA-256.
        if bytes(byte ^ 0xFF for byte in hashlib.sha256(data).digest()[:16]) != expected_hash:
            return None
        return name.decode(), data

    marker = b"site/index.html"
    for start, offset, size in sections:
        location = image.find(marker, offset, offset + size)
        if location != -1:
            break
    else:
        raise ValueError("The editor's HTML entry is missing")

    header = struct.pack("<QQ", start + location - offset, len(marker))
    matches = [match.start() for match in re.finditer(re.escape(header), image)]
    entries = [position for position in matches if file_entry(position)]
    if len(entries) != 1:
        raise ValueError("Could not identify the embedded editor asset table")

    pos = entries[0]
    while file_entry(pos - EMBEDDED_FILE.size):
        pos -= EMBEDDED_FILE.size

    result = {}
    while entry := file_entry(pos):
        name, data = entry
        if data is not None:
            path = PurePosixPath(name)
            if ".." in path.parts:
                raise ValueError(f"Unexpected asset path: {name}")
            result[path] = data
        pos += EMBEDDED_FILE.size
    if len(result) != 32:
        raise ValueError("Incomplete v0.8 editor asset table")
    return result


def make_icon(image, base, sections):
    chunks = []
    for icon_type, rva, length in ICON_RESOURCES:
        address = base + rva
        for start, offset, size in sections:
            if start <= address and address + length <= start + size:
                position = offset + address - start
                break
        else:
            raise ValueError("Could not locate a Livid icon resource")
        png = image[position:position + length]
        if not png.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid Livid icon resource")
        chunks.append(struct.pack(">4sI", icon_type, length + 8) + png)
    data = b"".join(chunks)
    return struct.pack(">4sI", b"icns", len(data) + 8) + data


def main():
    image = WINDOWS_BUILD.read_bytes()
    if hashlib.sha256(image).hexdigest() != WINDOWS_SHA256:
        raise ValueError("Expected the original, unmodified Code2-Offline-Editor-v0.8-Livid.exe")
    base, sections = pe_sections(image)
    assets = unpack_site(image, sections)
    index = PurePosixPath("site/index.html")
    assets[index] = assets[index].replace(
        b"</body></html>",
        b'<script src="/__offline.js"></script>\n'
        b'<script src="/__session.js"></script>\n</body></html>',
    )
    assets[PurePosixPath("site/__offline.js")] = (MACOS / "offline.js").read_bytes()
    assets[PurePosixPath("site/__session.js")] = (MACOS / "session.js").read_bytes()
    assets[PurePosixPath("site/Livid.icns")] = make_icon(image, base, sections)
    for path, data in assets.items():
        target = MACOS / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


if __name__ == "__main__":
    main()
