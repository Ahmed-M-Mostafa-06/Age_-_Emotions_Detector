import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.services.model_registry import registry

LONG_TEXT = "I went to school today and we had a really long day with many classes " * 3


@pytest.fixture(scope="module")
def client():
    # `with` makes the lifespan run so the models get loaded
    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_age_endpoint(client):
    r = client.post("/predict/age", json={"text": LONG_TEXT})
    assert r.status_code == 200
    body = r.json()
    assert body["label"] in settings.age_labels
    assert set(body["scores"]) == set(settings.age_labels)
    assert abs(sum(body["scores"].values()) - 1) < 0.01
    assert body["warning"] is None


def test_age_short_text_warning(client):
    r = client.post("/predict/age", json={"text": "short text"})
    assert r.status_code == 200
    assert r.json()["warning"] == "text_too_short"


def test_emotion_endpoint(client):
    r = client.post("/predict/emotion", json={"text": "I am so happy today!"})
    assert r.status_code == 200
    body = r.json()
    assert body["label"] in settings.emotion_labels          # model classes + neutral
    assert 0 <= body["confidence"] <= 1
    assert set(body["scores"]) == set(settings.emotion_classes)   # neutral is never a score key
    assert abs(sum(body["scores"].values()) - 1) < 0.01


def test_all_endpoint(client):
    r = client.post("/predict/all", json={"text": "hello there"})
    assert r.status_code == 200
    body = r.json()
    assert body["age"]["label"] in settings.age_labels
    assert body["emotion"]["label"] in settings.emotion_labels


def test_same_text_same_result(client):
    a = client.post("/predict/all", json={"text": "same text"}).json()
    b = client.post("/predict/all", json={"text": "same text"}).json()
    assert a == b


@pytest.mark.parametrize("text", ["", "   ", "x" * (settings.max_text_length + 1)])
def test_invalid_text(client, text):
    r = client.post("/predict/all", json={"text": text})
    assert r.status_code == 422


def test_missing_field(client):
    assert client.post("/predict/all", json={}).status_code == 422


# ---- neutral rule -----------------------------------------------------------------

class FixedEmotion:
    def __init__(self, scores):
        self.scores = scores

    def predict(self, text):
        return self.scores


def test_neutral_when_low_confidence(client, monkeypatch):
    monkeypatch.setattr(registry, "emotion", FixedEmotion(
        {"happy": 0.3, "sad": 0.25, "angry": 0.25, "fear": 0.2}))
    body = client.post("/predict/emotion", json={"text": "meh"}).json()
    assert body["label"] == "neutral"
    assert set(body["scores"]) == set(settings.emotion_classes)


def test_no_neutral_when_confident(client, monkeypatch):
    monkeypatch.setattr(registry, "emotion", FixedEmotion(
        {"happy": 0.8, "sad": 0.1, "angry": 0.05, "fear": 0.05}))
    body = client.post("/predict/emotion", json={"text": "yay"}).json()
    assert body["label"] == "happy"
    assert body["confidence"] == 0.8
