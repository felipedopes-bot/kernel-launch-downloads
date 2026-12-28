"""Read basic metadata from a standalone APK's binary AndroidManifest.xml."""
import struct
import zipfile

NO_INDEX = 0xFFFFFFFF


def read_apk(path):
    with zipfile.ZipFile(path) as apk:
        entry = apk.getinfo("AndroidManifest.xml")
        if entry.file_size > 4 * 1024 * 1024:
            raise ValueError("Manifesto do APK muito grande.")
        return manifest_metadata(apk.read(entry))


def manifest_metadata(data):
    def u16(at):
        return struct.unpack_from("<H", data, at)[0]

    def u32(at):
        return struct.unpack_from("<I", data, at)[0]

    if len(data) < 8 or u16(0) != 3 or not (8 <= u32(4) <= len(data)):
        raise ValueError("Manifesto Android inválido.")
    stop = u32(4)
    strings = []

    def string(index):
        if index >= len(strings):
            return ""
        return strings[index]

    pos = u16(2)
    while pos + 8 <= stop:
        typ, header, size = struct.unpack_from("<HHI", data, pos)
        if header < 8 or size < header or pos + size > stop:
            raise ValueError("Manifesto Android inválido.")
        end = pos + size
        if typ == 1:
            if header < 28:
                raise ValueError("Tabela de textos inválida.")
            count, _, flags, start, _ = struct.unpack_from("<IIIII", data, pos + 8)
            if count > 100000 or pos + header + count * 4 > end:
                raise ValueError("Tabela de textos inválida.")

            def length8(at):
                if at >= end:
                    raise ValueError("Texto fora do manifesto.")
                x = data[at]
                if x & 128:
                    if at + 1 >= end:
                        raise ValueError("Texto inválido.")
                    return ((x & 127) << 8) | data[at + 1], at + 2
                return x, at + 1

            def length16(at):
                x = u16(at)
                if x & 32768:
                    return ((x & 32767) << 16) | u16(at + 2), at + 4
                return x, at + 2

            strings = []
            for index in range(count):
                offset = pos + start + u32(pos + header + 4 * index)
                if not pos <= offset < end:
                    raise ValueError("Texto fora do manifesto.")
                if flags & 256:
                    _, at = length8(offset)
                    n, at = length8(at)
                    encoding = "utf-8"
                else:
                    n, at = length16(offset)
                    n *= 2
                    encoding = "utf-16le"
                if at + n > end:
                    raise ValueError("Texto inválido.")
                strings.append(data[at:at+n].decode(encoding))
        elif typ == 0x0102 and header >= 16:
            node = pos + header
            if node + 20 > end:
                raise ValueError("Elemento inválido.")
            if string(u32(node + 4)) == "manifest":
                off, step, count = struct.unpack_from("<HHH", data, node + 8)
                first = node + off
                if off < 20 or step < 20 or first + count * step > end:
                    raise ValueError("Atributos inválidos.")
                attrs = {}
                for i in range(count):
                    at = first + i * step
                    key = string(u32(at + 4))
                    raw = u32(at + 8)
                    dtype, val = data[at + 15], u32(at + 16)
                    if dtype == 3:
                        value = string(val)
                    elif dtype in (0x10, 0x11):
                        value = val
                    elif raw != NO_INDEX:
                        value = string(raw)
                    else:
                        value = None
                    attrs[key] = value
                if attrs.get("split") or attrs.get("isFeatureSplit"):
                    raise ValueError("Envie um APK completo, não um APK dividido.")
                low = int(attrs.get("versionCode") or 0)
                high = int(attrs.get("versionCodeMajor") or 0)
                code = (high << 32) | low
                if code < 1 or code > (1 << 63)-1:
                    raise ValueError("Código de versão inválido.")
                return {"package": attrs.get("package"), "versionCode": code,
                        "version": str(attrs.get("versionName") or code)}
        pos += size
    raise ValueError("Manifesto do APK não encontrado.")
