import pytest

from scripts.check_command_safety import main, violations


@pytest.mark.parametrize(
    "source",
    [
        "import os; os.system(user_input)",
        "import os as system; system.popen(user_input)",
        "from os import system as run; run(user_input)",
        "import os; os.execv(program, arguments)",
        "import subprocess; subprocess.run(user_input, shell=True)",
        "from subprocess import Popen as run; run(user_input)",
        "import asyncio as a; a.create_subprocess_shell(user_input)",
        "eval(user_input)",
        "exec(user_input)",
    ],
)
def test_detects_execution_without_running_attack(source):
    assert violations(source)


def test_shell_metacharacters_stay_plain_data():
    source = """
from pathlib import Path
payload = "; whoami & echo dummy | cat $(id) `id`"
path = Path("images") / "dummy.png"
contents = {"text": payload}
"""
    assert violations(source) == []


def test_current_backend_has_no_command_execution():
    assert main() == 0
