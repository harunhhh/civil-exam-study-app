"""通常APIを一時DB・実HTTPで同時検証する（架空ユーザのみ）。"""

import argparse
import json
import os
import socket
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from math import ceil
from pathlib import Path
from statistics import median
from threading import Barrier, BrokenBarrierError, Thread
from time import perf_counter, sleep


def summarize(samples):
    result = {}
    for endpoint in sorted({sample["endpoint"] for sample in samples}):
        chosen = [sample for sample in samples if sample["endpoint"] == endpoint]
        durations = sorted(sample["seconds"] for sample in chosen)
        result[endpoint] = {
            "requests": len(chosen),
            "status_counts": {
                str(code): sum(s["status"] == code for s in chosen)
                for code in sorted({s["status"] for s in chosen})
            },
            "median_seconds": round(median(durations), 3),
            "max_seconds": round(max(durations), 3),
            "p95_seconds": round(durations[ceil(len(durations) * 0.95) - 1], 3),
            "over_two_seconds": sum(duration > 2 for duration in durations),
        }
    return result


def exercise(base, users, rounds, history_per_user=0):
    import httpx

    barrier = Barrier(len(users))
    started = perf_counter()

    def learner(uid):
        samples = []
        try:
            with httpx.Client(
                base_url=base, timeout=60, trust_env=False, headers={"Origin": base}
            ) as client:

                def request(method, endpoint, expected=200, **kwargs):
                    before = perf_counter()
                    response = client.request(method, endpoint, **kwargs)
                    samples.append(
                        {
                            "endpoint": endpoint,
                            "status": response.status_code,
                            "seconds": perf_counter() - before,
                        }
                    )
                    if response.status_code != expected:
                        raise RuntimeError(f"{endpoint}: HTTP {response.status_code}")
                    return response.json() if response.content else None

                barrier.wait(timeout=60)
                user = request(
                    "POST",
                    "/api/auth/login",
                    json={"email": f"load{uid}@example.com", "password": "load-test-password!"},
                )
                assert user["id"] == uid
                for turn in range(rounds):
                    barrier.wait(timeout=60)
                    request("GET", "/api/filters?grade=2")
                    quiz = request(
                        "POST",
                        "/api/quiz-sessions",
                        json={"grade": 2, "count": 1, "question_types": ["fill_in"]},
                    )
                    question = quiz["questions"][0]
                    assert "correct_answer" not in question["blanks"][0]
                    marker = f"dummy-user-{uid}-round-{turn}"
                    barrier.wait(timeout=60)
                    result = request(
                        "POST",
                        "/api/answers",
                        json={
                            "question_id": question["question_id"],
                            "answers": [
                                {
                                    "blank_id": b["blank_id"],
                                    "answer": "架空正答" if b["label"] == "イ" else marker,
                                }
                                for b in question["blanks"]
                            ],
                        },
                    )
                    assert sorted(b["is_correct"] for b in result["results"]) == [False, True]
                    history = request("GET", "/api/me/answers?per_page=100")
                    assert history["user_id"] == uid
                    assert history["total"] == history_per_user + (turn + 1) * 2
                    expected_markers = {f"dummy-user-{uid}-round-{i}" for i in range(turn + 1)}
                    seen = {item["answer"] for item in history["items"]}
                    assert marker in seen
                    assert seen <= {
                        "架空正答",
                        f"seed-history-user-{uid}",
                        *expected_markers,
                    }
                    progress = request("GET", "/api/me/progress")
                    assert progress["answered_count"] == history_per_user + (turn + 1) * 2
                    assert progress["correct_count"] == turn + 1
                request("POST", "/api/auth/logout", expected=204)
                response = client.get("/api/auth/me")
                assert response.status_code == 401
            return {"user_id": uid, "ok": True, "samples": samples}
        except (
            AssertionError,
            RuntimeError,
            KeyError,
            ValueError,
            httpx.HTTPError,
            BrokenBarrierError,
        ) as error:
            barrier.abort()
            return {"user_id": uid, "ok": False, "error": str(error), "samples": samples}

    with ThreadPoolExecutor(max_workers=len(users)) as pool:
        rows = list(pool.map(learner, users))
    samples = [sample for row in rows for sample in row["samples"]]
    return {
        "users": len(users),
        "rounds": rounds,
        "wall_seconds": round(perf_counter() - started, 3),
        "successful_users": sum(row["ok"] for row in rows),
        "failed_users": [row["user_id"] for row in rows if not row["ok"]],
        "endpoints": summarize(samples),
        "rows": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--rounds", type=int, choices=range(1, 101), default=3)
    parser.add_argument("--questions", type=int, default=10)
    parser.add_argument("--history-per-user", type=int, default=0)
    args = parser.parse_args()
    if not 1 <= args.questions <= 5000 or not 0 <= args.history_per_user <= 10000:
        parser.error("問題数は1〜5000、利用者ごとの既存履歴数は0〜10000にしてください。")
    data_root = Path(__file__).resolve().parents[2] / "data"
    data_root.mkdir(exist_ok=True)
    if not args.output.resolve().is_relative_to(data_root.resolve()):
        parser.error("出力先はこのチェックアウトのdata/内にしてください。")
    with tempfile.TemporaryDirectory(prefix="backend-load-", dir=data_root) as temporary:
        temporary_path = Path(temporary).resolve()
        if not temporary_path.is_relative_to(data_root.resolve()):
            raise RuntimeError("一時DBの場所を確認できません。")
        # アプリをimportする前に専用DBと開発設定を指定し、既存DBへ接続しない。
        os.environ["SHIKAKU_DATABASE_URL"] = f"sqlite:///{(temporary_path / 'app.db').as_posix()}"
        os.environ["SHIKAKU_ENVIRONMENT"] = "development"
        os.environ["SHIKAKU_SESSION_COOKIE_SECURE"] = "false"
        os.environ["SHIKAKU_ALLOWED_HOSTS"] = '["127.0.0.1"]'
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{sock.getsockname()[1]}"
        os.environ["SHIKAKU_CORS_ORIGINS"] = json.dumps([base])
        import uvicorn
        from alembic import command
        from alembic.config import Config
        from sqlalchemy import func, select
        from sqlalchemy.orm import Session

        from app.core.passwords import hash_password
        from app.db.session import get_engine
        from app.main import create_app
        from app.models import AnswerLog, Blank, Field, Question, User

        command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
        engine = get_engine()
        hashed = hash_password("load-test-password!")
        with Session(engine) as db:
            field = db.scalar(select(Field).order_by(Field.field_id))
            db.add_all(
                [
                    User(
                        user_id=i,
                        login_id=f"load{i}@example.com",
                        name=f"架空利用者{i}",
                        role="learner",
                        password_hash=hashed,
                    )
                    for i in range(1, 41)
                ]
            )
            blank_ids = []
            for number in range(1, args.questions + 1):
                question = Question(
                    grade=2,
                    year=2025,
                    number=number,
                    field_id=field.field_id,
                    text=f"（負荷試験用の架空問題{number}）{{{{イ}}}}と{{{{ロ}}}}",
                )
                db.add(question)
                db.flush()
                blanks = [
                    Blank(question_id=question.question_id, label=label, correct_answer="架空正答")
                    for label in ("イ", "ロ")
                ]
                db.add_all(blanks)
                db.flush()
                blank_ids.extend(b.blank_id for b in blanks)
            if args.history_per_user:
                # 利用者ごとに過去履歴を用意。新規の書き込みと区別し、本人分だけ集計されるか検証。
                for uid in range(1, 41):
                    db.execute(
                        AnswerLog.__table__.insert(),
                        [
                            {
                                "user_id": uid,
                                "blank_id": blank_ids[i % len(blank_ids)],
                                "answer": f"seed-history-user-{uid}",
                                "is_correct": False,
                                "answered_at": datetime(2024, 1, 1, tzinfo=UTC),
                            }
                            for i in range(args.history_per_user)
                        ],
                    )
            db.commit()
        server = uvicorn.Server(uvicorn.Config(create_app(), log_level="error"))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = perf_counter() + 30
            while not server.started and thread.is_alive() and perf_counter() < deadline:
                sleep(0.05)
            if not server.started:
                raise RuntimeError("試験サーバーを起動できません。")
            runs = [
                exercise(base, range(1, 11), args.rounds, args.history_per_user),
                exercise(base, range(11, 41), args.rounds, args.history_per_user),
            ]
            with Session(engine) as db:
                counts = dict(
                    db.execute(
                        select(AnswerLog.user_id, func.count()).group_by(AnswerLog.user_id)
                    ).all()
                )
                persisted_ok = counts == {
                    uid: args.history_per_user + args.rounds * 2 for uid in range(1, 41)
                }
                journal_mode = db.connection().exec_driver_sql("PRAGMA journal_mode").scalar()
            report = {
                "scope": "同一PC・実HTTP・1worker・一時SQLite・40架空ユーザ。企業PCや実ブラウザでは未検証。",
                "runs": runs,
                "questions": args.questions,
                "history_per_user": args.history_per_user,
                "persisted_history_counts_ok": persisted_ok,
                "journal_mode": journal_mode,
            }
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            print(
                json.dumps(
                    {
                        "runs": [{k: v for k, v in run.items() if k != "rows"} for run in runs],
                        "persisted_history_counts_ok": persisted_ok,
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )
            return 0 if persisted_ok and all(not run["failed_users"] for run in runs) else 1
        finally:
            server.should_exit = True
            thread.join(timeout=15)
            sock.close()
            engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
