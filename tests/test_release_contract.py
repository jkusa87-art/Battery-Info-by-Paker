import json
import tempfile
import unittest
from pathlib import Path

from scripts.release_contract import draft_assets, project_version, version_code


class VersionCodeTests(unittest.TestCase):
    def test_strict_mapping(self):
        self.assertEqual(version_code("0.6.14"), 614)
        self.assertEqual(version_code("1.2.3"), 10203)

    def test_rejects_ambiguous_or_invalid_versions(self):
        for value in ("v0.6.14", "00.6.14", "0.06.14", "0.6.014", "0.100.0", "0.0.100", "0.0.0"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                version_code(value)


class ProjectVersionTests(unittest.TestCase):
    def make_project(self, root: Path, package="0.6.14", gradle="0.6.14", nsi="0.6.14"):
        (root / "desktop/installer").mkdir(parents=True)
        (root / "android/app").mkdir(parents=True)
        (root / "desktop/package.json").write_text(json.dumps({"version": package}), encoding="utf-8")
        (root / "android/app/build.gradle").write_text(
            f"def appVersion = System.getenv('APP_VERSION') ?: '{gradle}'", encoding="utf-8"
        )
        (root / "desktop/installer/battery.nsi").write_text(
            f'!define VERSION "{nsi}"', encoding="utf-8"
        )

    def test_versions_match(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.make_project(root)
            self.assertEqual(project_version(root), "0.6.14")

    def test_version_mismatch_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self.make_project(root, nsi="0.6.13")
            with self.assertRaises(ValueError):
                project_version(root)


class DraftAssetTests(unittest.TestCase):
    def make_assets(self, root: Path):
        for name in ("BatteryInfo-Windows.exe", "BatteryInfo-Windows7.exe", "BatteryInfo-Android.apk", "SHA256SUMS.txt"):
            (root / name).write_bytes(name.encode())
        return {
            "isDraft": True,
            "assets": [
                {"name": path.name, "size": path.stat().st_size}
                for path in root.iterdir()
            ],
        }

    def test_exact_draft_is_accepted(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            payload = self.make_assets(root)
            draft_assets(root, payload)

    def test_missing_unexpected_size_and_published_are_rejected(self):
        mutations = ("missing", "unexpected", "size", "published")
        for mutation in mutations:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                payload = self.make_assets(root)
                if mutation == "missing":
                    (root / "SHA256SUMS.txt").unlink()
                elif mutation == "unexpected":
                    (root / "extra.bin").write_bytes(b"x")
                elif mutation == "size":
                    payload["assets"][0]["size"] += 1
                else:
                    payload["isDraft"] = False
                with self.assertRaises(ValueError):
                    draft_assets(root, payload)


if __name__ == "__main__":
    unittest.main()
