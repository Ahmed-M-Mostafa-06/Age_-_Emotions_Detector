# Age & Emotion Detector: Backend (FastAPI)

## Run
```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt        # add requirements-dl.txt for Keras models
uvicorn app.main:app --reload
```
Then open http://localhost:8000/docs to try the endpoints.

## Tests
```bash
pytest
```

## Endpoints
| Method | Path | Purpose |
|---|---|---|
| POST | `/predict/age` | Age group |
| POST | `/predict/emotion` | Emotion |
| POST | `/predict/all` | Both together |
| GET | `/health` | Server status |

**Request:** `{"text": "..."}` (empty or > 5000 chars returns 422)

**Response (`/predict/all`):**
```json
{
  "age":     {"label": "adult", "confidence": 0.71, "scores": {"teen": 0.29, "adult": 0.71}, "warning": null},
  "emotion": {"label": "happy", "confidence": 0.62, "scores": {"happy": 0.62, "sad": 0.1, "angry": 0.08, "fear": 0.2}, "warning": null}
}
```

- **Age labels:** `teen` (13-17), `adult` (23+). `warning` = `"text_too_short"` when the text has fewer than 30 words (the model was trained on 30+ word posts).
- **Emotion labels:** model classes are `happy, sad, angry, fear` (this order). `neutral` is a backend rule: it is returned when the top probability is below `AED_NEUTRAL_THRESHOLD` (0.5). `scores` never contains `neutral`.

## Choosing the models
Set these in `.env` (see `.env.example`). Default is `mock` (no files needed).

| Variable | Values |
|---|---|
| `AED_AGE_MODEL` / `AED_EMOTION_MODEL` | `mock`, `logreg`, `svm` (classic ML), `keras` (rnn / bilstm / bert / roberta), `ensemble` |
| `AED_AGE_MEMBERS` / `AED_EMOTION_MEMBERS` | members of the ensemble, as `["kind:folder", ...]` |
| `AED_AGE_MODEL_DIR` / `AED_EMOTION_MODEL_DIR` | model folder, e.g. `models/age_bilstm`, `models/emotion_ml` |

**Final setup (best results in the team notebook, average of the members' scores):**

| Task | `AED_*_MODEL` | Members | Test macro F1 |
|---|---|---|---|
| Age | `ensemble` | `age_roberta` + `age_bert` + `age_ml` (svm) | 0.854 (0.931 per author) |
| Emotion | `ensemble` | `emotion_bert` + `emotion_bilstm` | 0.971 |

Put the folders from the Drive `models/` folder next to the backend (`models/age_roberta`, ...). Use a smaller setup if the server is weak (see below).

Examples:
```bash
# classic ML emotion + BiLSTM age
AED_EMOTION_MODEL=logreg AED_EMOTION_MODEL_DIR=models/emotion_ml
AED_AGE_MODEL=keras      AED_AGE_MODEL_DIR=models/age_bilstm      # pip install -r requirements-dl.txt
```
Model folders are the ones the team notebook saves (`config.json` + `model.keras`, or `feature_extractors.joblib` + `logreg.joblib`). At startup the server checks the classes in `config.json` against the labels above and refuses to start with a clear error if they differ or a file is missing. `/health` shows which model is serving each task.

## Status
| Item | Status |
|---|---|
| API, validation, neutral rule, short-text warning | Done, tested |
| Cleaning + 18 stylometric features | Copied from the notebook (`app/services/text_utils.py`), tested |
| Classic ML predictor (logreg / svm) | Done, tested on a small model trained in the test |
| Keras predictor (rnn / bilstm / bert / roberta) | Runs on Colab with the real models; BERT / RoBERTa use our own tokenizer (see below) |
| BERT / RoBERTa tokenizers (`subword_tokenizers.py`) | Pure Python, tested; ids checked against the real vocab files (`Hello world!` -> `101 7592 2088 999 102`) |
| Startup warm-up | Every model predicts once at startup, so a broken model stops the server with a clear error, not on the first request |
| random_forest / xgboost | Not served (they need the SVD features) |

## Why BERT / RoBERTa do not use the KerasHub preprocessor
On Colab the KerasHub preprocessor runs `tensorflow-text` kernels. They hit a **C++ check failure**
(`Check failed: it != end() key not found: N`) that kills the whole server process, so the Cloudflare tunnel
returned **502 Bad gateway** on the first request. A C++ abort cannot be caught with `try/except`, so the backend
no longer runs those kernels: `app/services/subword_tokenizers.py` rebuilds the same tokenization in plain Python
from the vocabulary files the notebook saved in `models/<name>/preprocessor/assets/tokenizer/`
(BERT: WordPiece, lowercase, `##`; RoBERTa: GPT-2 byte-level BPE) and settings from `tokenizer.json`.
The model (`model.keras`) is still loaded with Keras; only the tokenizer changed.

Small known differences from the KerasHub tokenizer: rare Unicode (some symbols, emoji, unusual accents) can be
split a little differently. For normal English posts and tweets the ids are the same.

## Open points
- Compare predictions of this tokenizer with the KerasHub one on a few hundred real texts (the Colab notebook `run_backend_colab_FINAL.ipynb` has a cell for that).
- Keep scikit-learn the same version as the Colab that trained the ML models (joblib files are version sensitive).
- Confirm the final model per task from the notebook comparison results.
- The frontend must use the new labels (`teen` / `adult`, and `neutral` from the neutral rule).
- Model files are large and are not included in this repo.
