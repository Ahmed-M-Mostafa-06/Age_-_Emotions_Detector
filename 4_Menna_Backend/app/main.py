from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routers import predict
from .services.model_registry import registry


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Runs once at server startup
    registry.load_all()
    yield


app = FastAPI(title="Age & Emotion Detector API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(predict.router)


@app.get("/", tags=["meta"])
def root():
    return {"name": "Age & Emotion Detector API", "docs": "/docs", "health": "/health"}


@app.get("/health", tags=["meta"])
def health():
    return {
        "status": "ok" if registry.ready else "loading",
        "age_model": settings.age_model,
        "emotion_model": settings.emotion_model,
        # which ensemble members actually loaded (None when the task does not use an ensemble)
        "age_members": getattr(registry.age, "loaded_names", None),
        "emotion_members": getattr(registry.emotion, "loaded_names", None),
    }
