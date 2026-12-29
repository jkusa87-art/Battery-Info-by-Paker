#!/usr/bin/env python3
"""Release invariants shared by CI and tests."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

SEMVER = re.compile(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\Z")
EXPECTED_ASSETS = {
    "BatteryInfo-Windows.exe",
    "BatteryInfo-Windows7.exe",
    "BatteryInfo-Android.apk",
    "SHA256SUMS.txt",
}


def version_code(version: str) -> int:
    match = SEMVER.fullmatch(version)
    if not match:
        raise ValueError(f"invalid semantic version: {version}")
    major, minor, patch = (int(value) for value in match.groups())
    if minor >= 100 or patch >= 100:
        raise ValueError("minor and patch must be below 100")
    code = major * 10000 + minor * 100 + patch
    if code <= 0:
        raise ValueError("version code must be positive")
    return code


def project_version(root: Path = Path(".")) -> str:
    package = json.loads((root / "desktop/package.json").read_text(encoding="utf-8"))
    package_version = package["version"]
    gradle = (root / "android/app/build.gradle").read_text(encoding="utf-8")
    nsi = (root / "desktop/installer/battery.nsi").read_text(encoding="utf-8-sig")

    gradle_match = re.search(
        r"System\.getenv\('APP_VERSION'\)\s*\?:\s*'([^']+)'", gradle
    )
    nsi_match = re.search(r'!define VERSION "([^"]+)"', nsi)
    if not gradle_match or not nsi_match:
        raise ValueError("version declaration is missing")

    versions = {package_version, gradle_match.group(1), nsi_match.group(1)}
    if len(versions) != 1:
        raise ValueError(f"project versions do not match: {sorted(versions)}")
    version_code(package_version)
    return package_version


def draft_assets(directory: Path, payload: dict) -> None:
    local = {
        path.name: path.stat().st_size
        for path in directory.iterdir()
        if path.is_file()
    }
    if set(local) != EXPECTED_ASSETS:
        raise ValueError(f"unexpected local assets: {sorted(local)}")
    if any(size <= 0 for size in local.values()):
        raise ValueError("local release assets must not be empty")
    if payload.get("isDraft") is not True:
        raise ValueError("release must remain a draft during verification")

    remote_assets = payload.get("assets")
    if not isinstance(remote_assets, list):
        raise ValueError("release assets are missing")
    remote = {}
    for asset in remote_assets:
        name, size = asset.get("name"), asset.get("size")
        if not isinstance(name, str) or not isinstance(size, int) or name in remote:
            raise ValueError("invalid or duplicate remote asset")
        remote[name] = size
    if remote != local:
        raise ValueError(f"draft assets differ: local={local}, remote={remote}")


def main(argv: list[str]) -> int:
    if len(argv) == 2 and argv[1] == "project":
        print(project_version())
        return 0
    if len(argv) == 4 and argv[1] == "draft":
        payload = json.loads(Path(argv[3]).read_text(encoding="utf-8"))
        draft_assets(Path(argv[2]), payload)
        return 0
    raise SystemExit("usage: release_contract.py project | draft DIRECTORY RELEASE_JSON")


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
