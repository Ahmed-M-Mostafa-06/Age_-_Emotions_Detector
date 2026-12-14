"""
Predictors.

Every model (mock or real) follows this interface:
    - load():        load the model (called once at server startup)
    - predict(text): returns dict[label, probability] over the MODEL classes (sums to 1)

Cleaning / feature code is shared with training (see text_utils.py).
"""
import hashlib
import logging
import json
import math
import os
import re
import threading
from abc import ABC, abstractmethod
from pathlib import Path

import numpy as np

from .subword_tokenizers import load_encoder
from .text_utils import clean_text, clean_tweet, stylometric_features

MAX_CHARS_FOR_CHAR_NGRAMS = 1500   # same cut as the training notebook


log = logging.getLogger("aed.predictors")


class BasePredictor(ABC):
    def __init__(self, labels: list[str]):
        self.labels = labels

    @abstractmethod
    def load(self) -> None: ...

    @abstractmethod
    def predict(self, text: str) -> dict[str, float]: ...


def _read_config(model_dir: Path) -> dict:
    cfg_path = model_dir / "config.json"
    if not cfg_path.exists():
        raise FileNotFoundError(f"Missing {cfg_path}")
    return json.loads(cfg_path.read_text(encoding="utf-8"))


def _check_classes(model_dir: Path, cfg: dict, expected: list[str]) -> None:
    classes = cfg.get("classes")
    if classes != expected:
        raise ValueError(
            f"{model_dir}: classes in config.json are {classes}, but the API expects {expected}. "
            "Fix AED_* labels or the model folder."
        )


def _softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


class MockPredictor(BasePredictor):
    """Fake model: returns a deterministic result per text (hash based). Not a real prediction."""

    def load(self) -> None:
        pass

    def predict(self, text: str) -> dict[str, float]:
        digest = hashlib.sha256(text.encode("utf-8")).digest()
        raw = [digest[i] + 1 for i in range(len(self.labels))]
        exps = [math.exp(r / 64) for r in raw]
        total = sum(exps)
        return {label: e / total for label, e in zip(self.labels, exps)}


class MLPredictor(BasePredictor):
    """
    Classic ML model from Mariam's part: word TF-IDF + char TF-IDF + 18 stylometric features
    (scaled) -> LogisticRegression / LinearSVC.

    model_dir must contain: config.json, feature_extractors.joblib, <model_name>.joblib
    Only the sparse models (logreg, svm) are supported. random_forest / xgboost need the SVD
    features and are not served.
    """

    SUPPORTED = ("logreg", "svm")

    def __init__(self, labels: list[str], model_dir: str, model_name: str, clean_fn):
        super().__init__(labels)
        if model_name not in self.SUPPORTED:
            raise ValueError(f"ML model '{model_name}' is not supported here; use one of {self.SUPPORTED}")
        self.model_dir = Path(model_dir)
        self.model_name = model_name
        self.clean_fn = clean_fn

    def load(self) -> None:
        import joblib

        cfg = _read_config(self.model_dir)
        _check_classes(self.model_dir, cfg, self.labels)
        self.fe = joblib.load(self.model_dir / "feature_extractors.joblib")
        self.clf = joblib.load(self.model_dir / f"{self.model_name}.joblib")
        if self.clf.coef_.shape[0] != len(self.labels) and not (
            len(self.labels) == 2 and self.clf.coef_.shape[0] == 1
        ):
            raise ValueError(f"{self.model_name} has {self.clf.coef_.shape[0]} outputs, expected {len(self.labels)}")

    def _features(self, text: str):
        from scipy.sparse import csr_matrix, hstack

        w = self.fe["word_tfidf"].transform([text])
        c = self.fe["char_tfidf"].transform([text[:MAX_CHARS_FOR_CHAR_NGRAMS]])
        style = np.array([stylometric_features(text)], dtype="float32")
        s = csr_matrix(self.fe["style_scaler"].transform(style).astype("float32"))
        X = hstack([w, c, s]).tocsr()
        if X.shape[1] != self.clf.coef_.shape[1]:
            raise ValueError(f"feature size mismatch: {X.shape[1]} vs {self.clf.coef_.shape[1]}")
        return X

    def predict(self, text: str) -> dict[str, float]:
        X = self._features(self.clean_fn(text))
        if hasattr(self.clf, "predict_proba"):
            probs = self.clf.predict_proba(X)[0]
        else:                                            # LinearSVC: no probabilities -> softmax of the margins
            d = self.clf.decision_function(X)
            if d.ndim == 1:
                d = np.stack([-d, d], axis=1)
            probs = _softmax(d)[0]
        return {label: float(p) for label, p in zip(self.labels, probs)}


class KerasPredictor(BasePredictor):
    """
    Deep-learning model from Ahmed's part (RNN / BiLSTM / BERT / RoBERTa), saved by the notebook.

    model_dir contains model.keras + config.json (and a preprocessor/ folder for BERT / RoBERTa).
    - rnn / bilstm: the model takes RAW text, shape (batch, 1) (the vectorizer is inside the model).
    - bert / roberta: the text is tokenized by OUR pure-Python tokenizer (subword_tokenizers.py), built from
      the vocabulary files in preprocessor/. We deliberately do NOT use the KerasHub preprocessor at serving
      time: it runs tensorflow-text kernels that abort the whole process on Colab (502 from the tunnel).
    """

    def __init__(self, labels: list[str], model_dir: str, clean_fn):
        super().__init__(labels)
        self.model_dir = Path(model_dir)
        self.clean_fn = clean_fn
        self._lock = threading.Lock()      # one inference at a time per model (FastAPI uses a thread pool)

    def load(self) -> None:
        os.environ.setdefault("KERAS_BACKEND", "tensorflow")   # must be set before importing keras
        import keras

        cfg = _read_config(self.model_dir)
        _check_classes(self.model_dir, cfg, self.labels)
        self.kind = cfg["model"]
        if self.kind in ("bert", "roberta"):
            import keras_hub  # noqa: F401  (only registers the BERT / RoBERTa classes so the file can be loaded)
        self.model = keras.models.load_model(self.model_dir / "model.keras", compile=False)
        self.encoder = None
        if self.kind in ("bert", "roberta"):
            self.encoder = load_encoder(self.model_dir, self.kind, cfg["seq_len"])
            self.input_keys = cfg["inputs"]

    @staticmethod
    def _fix_empty(text: str) -> str:
        # the notebook replaces punctuation-only texts (they become all padding and crash cuDNN LSTM)
        strip = re.compile(r"[!\"#$%&()*+,\-./:;<=>?@\[\\\]^_`{|}~']")
        return "emptytext" if strip.sub("", text.lower()).strip() == "" else text

    def predict(self, text: str) -> dict[str, float]:
        text = self._fix_empty(self.clean_fn(text))
        if self.encoder is None:
            import tensorflow as tf

            inputs = tf.constant([[text]])
        else:
            enc = self.encoder(text)
            inputs = {k: enc[k] for k in self.input_keys}
        with self._lock:
            probs = np.asarray(self.model(inputs, training=False))[0]
        return {label: float(p) for label, p in zip(self.labels, probs)}


class EnsemblePredictor(BasePredictor):
    """Plain average of the member models' scores (same rule as the team notebook's run_ensemble)."""

    def __init__(self, labels: list[str], members: list[BasePredictor], names: list[str] | None = None):
        super().__init__(labels)
        if len(members) < 2:
            raise ValueError("An ensemble needs at least 2 members")
        self.members = members
        self.names = names or [f"member{i}" for i in range(len(members))]
        self.loaded_names: list[str] = []

    def load(self) -> None:
        # A member that cannot be loaded (missing folder, joblib from another scikit-learn / cuML, ...)
        # is skipped with a warning instead of stopping the whole server. At least one must load.
        ok_members, ok_names = [], []
        for name, m in zip(self.names, self.members):
            try:
                m.load()
                m.predict("warm up text for the ensemble member")
                ok_members.append(m)
                ok_names.append(name)
            except Exception as e:  # noqa: BLE001
                log.warning("ensemble member %s skipped: %s: %s", name, type(e).__name__, e)
        if not ok_members:
            raise RuntimeError(f"No ensemble member could be loaded: {self.names}")
        self.members = ok_members
        self.loaded_names = ok_names
        log.warning("ensemble ready with %d/%d members: %s", len(ok_names), len(self.names), ok_names)

    def predict(self, text: str) -> dict[str, float]:
        outs = [m.predict(text) for m in self.members]
        return {label: float(np.mean([o[label] for o in outs])) for label in self.labels}


def build_predictor(kind: str, labels: list[str], model_dir: str, clean_fn,
                    members: list[str] | None = None) -> BasePredictor:
    """Pick the predictor class from the AED_*_MODEL setting."""
    if kind == "mock":
        return MockPredictor(labels)
    if kind in MLPredictor.SUPPORTED:
        return MLPredictor(labels, model_dir, kind, clean_fn)
    if kind == "keras":
        return KerasPredictor(labels, model_dir, clean_fn)
    if kind == "ensemble":
        built = []
        for spec in members or []:
            member_kind, _, path = spec.partition(":")        # "keras:models/age_bert"
            if member_kind == "ensemble" or not path and member_kind != "mock":
                raise ValueError(f"Bad ensemble member '{spec}', use kind:folder (kind = keras | logreg | svm)")
            built.append(build_predictor(member_kind, labels, path, clean_fn))
        return EnsemblePredictor(labels, built, names=list(members or []))
    raise ValueError(f"Unknown model type '{kind}'. Use mock, logreg, svm, keras or ensemble.")
