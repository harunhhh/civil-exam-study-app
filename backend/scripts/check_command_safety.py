"""OSコマンドを実行しない方針を、ASTで検査する。コード自体は実行しない。"""

import ast
import sys
from pathlib import Path


def violations(source: str) -> list[tuple[int, str]]:
    tree = ast.parse(source)
    aliases = {}
    errors = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                aliases[alias.asname or alias.name.split(".")[0]] = (
                    alias.name if alias.asname else alias.name.split(".")[0]
                )
                if alias.name == "subprocess" or alias.name.startswith("subprocess."):
                    errors.append(
                        (node.lineno, "subprocessの導入には安全な設計のレビューが必要です")
                    )
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            for alias in node.names:
                aliases[alias.asname or alias.name] = module + "." + alias.name
            if module == "subprocess" or module.startswith("subprocess."):
                errors.append((node.lineno, "subprocessの導入には安全な設計のレビューが必要です"))

    def name_of(node):
        if isinstance(node, ast.Name):
            return aliases.get(node.id, node.id)
        if isinstance(node, ast.Attribute):
            return name_of(node.value) + "." + node.attr
        return ""

    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        name = name_of(node.func)
        dangerous_os = name.startswith("os.") and (
            name in {"os.system", "os.popen"} or name.split(".")[-1].startswith(("exec", "spawn"))
        )
        if (
            dangerous_os
            or name in {"eval", "exec", "builtins.eval", "builtins.exec"}
            or name.startswith("asyncio.create_subprocess")
        ):
            errors.append((node.lineno, "外部コマンド・動的コードの実行を許可していません"))
    return sorted(set(errors))


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    failures = []
    for folder in (root / "app", root / "scripts"):
        for path in sorted(folder.rglob("*.py")):
            for line, message in violations(path.read_text(encoding="utf-8-sig")):
                failures.append(f"{path.relative_to(root)}:{line}: {message}")
    if failures:
        print("\n".join(failures), file=sys.stderr)
        return 1
    print("OSコマンドを実行しない方針の検査に成功しました。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
