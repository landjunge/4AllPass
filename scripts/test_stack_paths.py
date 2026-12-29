"""Simulate proposed mounts without starting any containers."""

import runpy
import unittest
from pathlib import Path


class StackPaths(unittest.TestCase):
    def test_existing_volume_is_mandatory(self):
        verify = runpy.run_path(
            str(Path(__file__).parents[1] / "deploy/verify-existing-stack.py")
        )["verify_plan"]
        logical = "fourallpass-postgres-data"
        volume = {"external": True, "name": "4allpass_fourallpass-postgres-data"}
        mount = {"source": logical, "target": "/var/lib/postgresql/data"}
        plan = {
            "name": "4allpass",
            "volumes": {logical: volume},
            "services": {"postgres": {"volumes": [mount]}},
        }
        verify(plan)
        for obj, key, bad in [
            (plan, "name", "other"),
            (volume, "external", False),
            (volume, "name", "replacement"),
            (mount, "source", "other"),
        ]:
            original = obj[key]
            obj[key] = bad
            with self.assertRaises(SystemExit):
                verify(plan)
            obj[key] = original


if __name__ == "__main__":
    unittest.main()
