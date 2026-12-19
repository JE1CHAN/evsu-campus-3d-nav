from types import SimpleNamespace

from app.config import Settings
from app.services import llm


def test_ask_gemini_sends_agila_identity_in_system_instruction(monkeypatch):
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured.update(model=model, contents=contents, config=config)
            return SimpleNamespace(text="I am AGILA, your campus guide.")

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(llm, "_get_client", lambda: FakeClient())
    monkeypatch.setattr(llm, "get_settings", lambda: Settings(gemini_model="test-model"))

    answer = llm.ask_gemini("Where is the registrar?")

    assert answer == "I am AGILA, your campus guide."
    assert captured["model"] == "test-model"
    assert captured["contents"] == "Where is the registrar?"
    assert "You are AGILA" in captured["config"].system_instruction
    assert "questions unrelated to EVSU-OC" in captured["config"].system_instruction
    assert "plain text only" in captured["config"].system_instruction
    assert "[BUILDING DIRECTORY ROOM] matches the question" in captured["config"].system_instruction
