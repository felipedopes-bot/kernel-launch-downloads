import hashlib
import json
import re
import sys
from pathlib import Path
from apkmeta import read_apk


def publish(apk, info, tag, repo, certs):
    if not re.fullmatch(r"app-v[A-Za-z0-9._-]+", tag):
        raise ValueError("Tag inválida; use app-v1, app-v2 etc.")
    apk = Path(apk)
    if apk.name != "application.apk" or not 0 < apk.stat().st_size <= 500 * 1024 * 1024:
        raise ValueError("Escolha um APK completo chamado application.apk de até 500 MB.")
    meta = read_apk(apk)
    pkg = meta.get("package")
    if not pkg or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+",pkg) or pkg == "com.kernellaunch.app":
        raise ValueError("Pacote inválido.")
    with apk.open("rb") as f:
        sha = hashlib.file_digest(f,"sha256").hexdigest()
    download=f"https://github.com/{repo}/releases/download/{tag}/application.apk"
    current = json.loads(Path("release.json").read_text())["release"]
    if current:
        if pkg != current["package"]:
            raise ValueError("A publicação deve manter o mesmo pacote Android.")
        if certs != current.get("signers"):
            raise ValueError("A assinatura do APK foi alterada.")
        if meta["versionCode"] < current["versionCode"]:
            raise ValueError("O código de versão do APK não pode ser menor que o anterior.")
        if current.get("publishedAt") and info.get("published_at") and info["published_at"] < current["publishedAt"]:
            raise ValueError("Esta publicação é anterior à versão já disponível.")
    name = (info.get("name") or pkg).strip()[:100]
    notes = (info.get("body") or "").strip()[:4000]
    release = {**meta, "name":name, "notes":notes, "sha256":sha, "size":apk.stat().st_size,
               "download":download,
               "signers":certs, "publishedAt":info.get("published_at")}
    Path("release.json").write_text(json.dumps({"release":release},ensure_ascii=False,indent=2)+"\n","utf-8")


if __name__ == "__main__":
    apk, info, tag, repo, cert_path = sys.argv[1:]
    certs = sorted(re.findall(r"certificate SHA-256 digest:\s*([a-fA-F0-9]{64})",Path(cert_path).read_text()))
    if not certs:
        raise ValueError("Nenhum certificado de assinatura válido encontrado.")
    publish(apk,json.loads(Path(info).read_text()),tag,repo,certs)
