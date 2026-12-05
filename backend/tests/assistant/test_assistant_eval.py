"""Testy skryptu CLI scripts/eval_llm.py (lokalny provider, --thinking none, usage)."""

import json
import sys

import httpx
import pytest

from scripts import eval_llm


async def test_eval_local_provider_without_api_key_and_reports_usage(monkeypatch) -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={
                "model": "qwen2.5:7b",
                "choices": [{"message": {"content": "To timer."}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 50, "completion_tokens": 10, "total_tokens": 60},
            },
        )

    orig_cls = eval_llm.OpenAICompatibleLLMProvider
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        monkeypatch.setattr(
            eval_llm,
            "OpenAICompatibleLLMProvider",
            lambda settings: orig_cls(settings, http_client=client),
        )

        results = await eval_llm._run_eval(
            ["Do czego NE555?"],
            knowledge=None,
            component_id=None,
            device_id=None,
            overrides={
                "llm_base_url": "http://localhost:11434/v1",
                "llm_api_key": "",
                "llm_model": "qwen2.5:7b",
                "llm_enable_thinking": None,
            },
        )

    assert captured["auth"] is None
    assert "chat_template_kwargs" not in captured["body"]
    assert results[0]["status"] == "ok"
    assert results[0]["answer"] == "To timer."
    assert results[0]["finish_reason"] == "stop"
    assert results[0]["usage"] == {
        "prompt_tokens": 50,
        "completion_tokens": 10,
        "total_tokens": 60,
    }


def test_eval_cli_parses_thinking_none_and_exits_zero(monkeypatch, tmp_path) -> None:
    captured_overrides: dict = {}

    async def fake_run_eval(questions, **kwargs):
        captured_overrides.update(kwargs["overrides"])
        return [{"status": "ok", "question": questions[0]}]

    monkeypatch.setattr(eval_llm, "_run_eval", fake_run_eval)
    out_file = tmp_path / "out.json"
    monkeypatch.setattr(
        sys,
        "argv",
        ["eval_llm.py", "Co to NE555?", "--thinking", "none", "--out", str(out_file)],
    )

    exit_code = eval_llm.main()
    assert exit_code == 0
    assert captured_overrides["llm_enable_thinking"] is None
    assert json.loads(out_file.read_text(encoding="utf-8"))[0]["status"] == "ok"


async def test_eval_cloud_without_api_key_exits() -> None:
    with pytest.raises(SystemExit, match="LLM_API_KEY"):
        await eval_llm._run_eval(
            ["Pytanie?"],
            knowledge=None,
            component_id=None,
            device_id=None,
            overrides={
                "llm_base_url": "https://integrate.api.nvidia.com/v1",
                "llm_api_key": "",
            },
        )
