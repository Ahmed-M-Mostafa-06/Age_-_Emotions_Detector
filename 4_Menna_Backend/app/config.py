"""Project settings. Any value can be overridden with AED_* environment variables (or a .env file)."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AED_", env_file=".env")

    # ---- which model serves each task -------------------------------------------------
    # "mock"            fake deterministic model (default, no files needed)
    # "logreg" | "svm"  classic ML model (feature_extractors.joblib + <name>.joblib)
    # "keras"           any Keras model folder (rnn / bilstm / bert / roberta) written by the notebook
    # "ensemble"        average of several models (what Ahmed's final results use), see *_members below
    age_model: str = "mock"
    age_model_dir: str = "models/age_bilstm"

    emotion_model: str = "mock"
    emotion_model_dir: str = "models/emotion_ml"

    # Members of the final ensembles, as "kind:folder" (kind = keras | logreg | svm).
    # Defaults = the best combinations found in the team notebook (results/age_ensemble, results/emotion_ensemble):
    #   age:     RoBERTa + BERT + SVM        -> macro F1 0.854 (author level 0.931)
    #   emotion: BERT + BiLSTM               -> macro F1 0.971
    age_members: list[str] = ["keras:models/age_roberta", "keras:models/age_bert", "svm:models/age_ml"]
    emotion_members: list[str] = ["keras:models/emotion_bert", "keras:models/emotion_bilstm"]

    # ---- labels (must match the models' config.json; checked at startup) ---------------
    # Age: teen = 13-17, adult = 23+  (blogtext has no 18-22)
    age_labels: list[str] = ["teen", "adult"]
    # The emotion MODEL has 4 classes, in this exact order (from the notebook).
    emotion_classes: list[str] = ["happy", "sad", "angry", "fear"]

    # "neutral" is NOT a model class: it is returned when the top emotion probability is below this value
    neutral_threshold: float = 0.5
    neutral_label: str = "neutral"

    # The age model was trained on posts with >= 30 words; shorter texts get a warning
    min_words_age: int = 30

    # Maximum input text length (characters)
    max_text_length: int = 5000

    # Origins allowed to call the API (React usually runs on 5173 or 3000)
    # "*" = any origin. The frontend normally calls the API through its own /api proxy (no CORS at all),
    # but the Colab tunnel URL / a tablet on the LAN can also call it directly.
    cors_origins: list[str] = ["*"]

    @property
    def emotion_labels(self) -> list[str]:
        """Every label the API can return for emotion (model classes + neutral)."""
        return [*self.emotion_classes, self.neutral_label]


settings = Settings()
