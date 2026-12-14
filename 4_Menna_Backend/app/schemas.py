"""Request and response shapes. This is the contract the frontend builds on."""
from pydantic import BaseModel, Field, field_validator

from .config import settings


class TextRequest(BaseModel):
    text: str = Field(..., description="Text to analyze")

    @field_validator("text")
    @classmethod
    def validate_text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Text must not be empty")
        if len(v) > settings.max_text_length:
            raise ValueError(f"Text must not exceed {settings.max_text_length} characters")
        return v


class Prediction(BaseModel):
    label: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    # Probabilities of the MODEL classes (sum to 1). For emotion this has no "neutral" key.
    scores: dict[str, float]
    # Optional note for the UI, e.g. "text_too_short"
    warning: str | None = None


class AllPredictions(BaseModel):
    age: Prediction
    emotion: Prediction
