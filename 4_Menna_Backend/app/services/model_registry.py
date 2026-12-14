"""Loads the models once at server startup and keeps them in memory."""
import logging
import time

from ..config import settings
from ..schemas import AllPredictions, Prediction
from .predictors import BasePredictor, build_predictor
from .text_utils import clean_text, clean_tweet, count_words

log = logging.getLogger("aed.registry")

# Used to warm every model up at startup: a broken model must fail HERE (with a clear log),
# not on the first real request.
WARMUP_TEXT = "I am so happy today, my friends and I are going to the beach and it is going to be great!"


class ModelRegistry:
    def __init__(self) -> None:
        self.age: BasePredictor | None = None
        self.emotion: BasePredictor | None = None

    def load_all(self) -> None:
        # Fail fast with a clear message if a real model cannot be loaded.
        self.age = build_predictor(
            settings.age_model, settings.age_labels, settings.age_model_dir, clean_text, settings.age_members
        )
        self.emotion = build_predictor(
            settings.emotion_model, settings.emotion_classes, settings.emotion_model_dir, clean_tweet,
            settings.emotion_members,
        )
        for name, model in (("age", self.age), ("emotion", self.emotion)):
            t0 = time.time()
            try:
                model.load()
                model.predict(WARMUP_TEXT)
            except Exception as e:
                raise RuntimeError(f"Could not load the {name} model: {type(e).__name__}: {e}") from e
            log.warning("%s model ready (%.1fs)", name, time.time() - t0)

    @property
    def ready(self) -> bool:
        return self.age is not None and self.emotion is not None

    @staticmethod
    def _to_prediction(scores: dict[str, float], warning: str | None = None) -> Prediction:
        label = max(scores, key=scores.get)
        return Prediction(
            label=label,
            confidence=round(scores[label], 4),
            scores={k: round(v, 4) for k, v in scores.items()},
            warning=warning,
        )

    def predict_age(self, text: str) -> Prediction:
        warning = None
        if count_words(text) < settings.min_words_age:
            warning = "text_too_short"      # the age model was trained on posts of 30+ words
        return self._to_prediction(self.age.predict(text), warning)

    def predict_emotion(self, text: str) -> Prediction:
        scores = self.emotion.predict(text)
        pred = self._to_prediction(scores)
        # "neutral" is a backend rule, not a model class: low top probability -> neutral
        if pred.confidence < settings.neutral_threshold:
            return Prediction(
                label=settings.neutral_label,
                confidence=round(1 - pred.confidence, 4),
                scores=pred.scores,
            )
        return pred

    def predict_all(self, text: str) -> AllPredictions:
        return AllPredictions(age=self.predict_age(text), emotion=self.predict_emotion(text))


registry = ModelRegistry()
