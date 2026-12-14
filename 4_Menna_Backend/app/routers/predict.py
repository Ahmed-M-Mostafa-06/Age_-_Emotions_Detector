from fastapi import APIRouter, HTTPException

from ..schemas import AllPredictions, Prediction, TextRequest
from ..services.model_registry import registry

router = APIRouter(prefix="/predict", tags=["predict"])


def _ensure_ready() -> None:
    if not registry.ready:
        raise HTTPException(status_code=503, detail="Models are still loading")


# Plain `def` endpoints (not async) so FastAPI runs them in a threadpool
# and the server is not blocked during inference.

@router.post("/age", response_model=Prediction)
def predict_age(req: TextRequest):
    _ensure_ready()
    return registry.predict_age(req.text)


@router.post("/emotion", response_model=Prediction)
def predict_emotion(req: TextRequest):
    _ensure_ready()
    return registry.predict_emotion(req.text)


@router.post("/all", response_model=AllPredictions)
def predict_all(req: TextRequest):
    _ensure_ready()
    return registry.predict_all(req.text)
