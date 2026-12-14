"""Tests the REAL ML code path (cleaning + 18 stylometric features + scaler + sklearn model)
with a tiny model trained on the fly, because the real model files are not in the repo."""
import json

import joblib
import numpy as np
import pytest
from scipy.sparse import csr_matrix, hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from app.services.predictors import MLPredictor, build_predictor
from app.services.text_utils import STYLE_NAMES, clean_tweet, stylometric_features

CLASSES = ["happy", "sad", "angry", "fear"]
DATA = [
    ("I am so happy and glad today", 0), ("what a wonderful joyful day!", 0),
    ("I feel sad and lonely", 1), ("so much sorrow and tears", 1),
    ("I am furious and angry!!", 2), ("this makes me so mad", 2),
    ("I am scared and afraid", 3), ("terrified of the dark night", 3),
]


@pytest.fixture()
def model_dir(tmp_path):
    texts = [clean_tweet(t) for t, _ in DATA]
    y = [l for _, l in DATA]
    word = TfidfVectorizer(ngram_range=(1, 2), min_df=1).fit(texts)
    char = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=1).fit(texts)
    scaler = StandardScaler().fit(np.array([stylometric_features(t) for t in texts], dtype="float32"))
    X = hstack([word.transform(texts), char.transform(texts),
                csr_matrix(scaler.transform(np.array([stylometric_features(t) for t in texts], dtype="float32")))]).tocsr()
    clf = LogisticRegression(max_iter=500).fit(X, y)
    joblib.dump({"word_tfidf": word, "char_tfidf": char, "style_scaler": scaler}, tmp_path / "feature_extractors.joblib")
    joblib.dump(clf, tmp_path / "logreg.joblib")
    (tmp_path / "config.json").write_text(json.dumps({"classes": CLASSES}))
    return str(tmp_path)


def test_style_features_are_18():
    assert len(stylometric_features("Hello world!! lol :)")) == len(STYLE_NAMES) == 18


def test_real_ml_predictor(model_dir):
    p = build_predictor("logreg", CLASSES, model_dir, clean_tweet)
    p.load()
    text = "I am so happy and glad"
    out = p.predict(text)
    assert list(out) == CLASSES
    assert abs(sum(out.values()) - 1) < 1e-6

    # same pipeline computed by hand must give the same probabilities
    fe = joblib.load(f"{model_dir}/feature_extractors.joblib")
    clf = joblib.load(f"{model_dir}/logreg.joblib")
    t = clean_tweet(text)
    style = np.array([stylometric_features(t)], dtype="float32")
    X = hstack([fe["word_tfidf"].transform([t]), fe["char_tfidf"].transform([t[:1500]]),
                csr_matrix(fe["style_scaler"].transform(style))]).tocsr()
    expected = clf.predict_proba(X)[0]
    assert np.allclose([out[c] for c in CLASSES], expected, atol=1e-5)


def test_wrong_classes_are_rejected(model_dir):
    p = MLPredictor(["a", "b", "c", "d"], model_dir, "logreg", clean_tweet)
    with pytest.raises(ValueError):
        p.load()


# ---- ensemble ---------------------------------------------------------------------

def test_ensemble_averages_members(model_dir):
    from app.services.predictors import EnsemblePredictor

    class Fixed:
        def __init__(self, d): self.d = d
        def load(self): pass
        def predict(self, text): return self.d

    a = Fixed({"happy": 0.8, "sad": 0.1, "angry": 0.05, "fear": 0.05})
    b = Fixed({"happy": 0.2, "sad": 0.5, "angry": 0.2, "fear": 0.1})
    ens = EnsemblePredictor(CLASSES, [a, b])
    out = ens.predict("x")
    assert out == pytest.approx({"happy": 0.5, "sad": 0.3, "angry": 0.125, "fear": 0.075})


def test_ensemble_built_from_member_specs(model_dir):
    ens = build_predictor("ensemble", CLASSES, "", clean_tweet,
                          members=[f"logreg:{model_dir}", f"logreg:{model_dir}"])
    ens.load()
    single = build_predictor("logreg", CLASSES, model_dir, clean_tweet)
    single.load()
    text = "I am scared and afraid"
    assert ens.predict(text) == pytest.approx(single.predict(text))


def test_ensemble_needs_two_members():
    with pytest.raises(ValueError):
        build_predictor("ensemble", CLASSES, "", clean_tweet, members=["mock:"])


# ---- keras-hub preprocessor fallback (fake keras_hub, no download) ------------------



def test_ensemble_skips_member_that_cannot_load():
    from app.services.predictors import build_predictor
    from app.services.text_utils import clean_text
    ens = build_predictor("ensemble", ["teen", "adult"], "", clean_text,
                          ["mock:", "svm:models/does_not_exist"])
    ens.load()
    assert ens.loaded_names == ["mock:"]
    scores = ens.predict("hello there my friends")
    assert set(scores) == {"teen", "adult"}


def test_ensemble_fails_when_no_member_loads():
    import pytest
    from app.services.predictors import build_predictor
    from app.services.text_utils import clean_text
    ens = build_predictor("ensemble", ["teen", "adult"], "", clean_text,
                          ["svm:models/nope1", "svm:models/nope2"])
    with pytest.raises(RuntimeError):
        ens.load()
