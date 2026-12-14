"""Stand-in FastAPI backend for testing the frontend ONLY — not the real project backend.

Run:  pip install fastapi uvicorn  &&  uvicorn test_backend:app --port 8000   (from the tools/ folder)
Switch response shape:  curl -X POST http://localhost:8000/schema/flat_noconf
Shapes: nested, flat_noconf, percent, probs, separate_only, malformed, error500, slow
"""
import os, time
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

SCHEMA = {'v': os.environ.get('SCHEMA', 'nested')}
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])

class Req(BaseModel):
    text: str

def emo(t):
    t = t.lower()
    for k, l in [('happy', 'joy'), ('sad', 'sadness'), ('furious', 'anger'), ('scared', 'fear')]:
        if k in t: return l
    return 'neutral'

@app.get('/')
def root(): return {'status': 'ok'}

@app.post('/schema/{v}')
def set_schema(v: str):
    SCHEMA['v'] = v; return {'schema': v}

@app.post('/all/predict')
def all_predict(r: Req):
    v = SCHEMA['v']
    if not r.text.strip(): raise HTTPException(400, 'Text must not be empty')
    if v == 'separate_only': raise HTTPException(404, 'Not Found')
    if v == 'error500': raise HTTPException(500, 'Model failed to load')
    if v == 'slow': time.sleep(30)
    e = emo(r.text)
    if v == 'nested':
        return {'age': {'label': '25-34', 'confidence': 0.71}, 'emotion': {'label': e, 'confidence': 0.88}}
    if v == 'flat_noconf':
        return {'age_group': '18-24', 'emotion': e.upper()}
    if v == 'percent':
        return {'age': '35-49', 'age_confidence': 64, 'emotion': e, 'emotion_confidence': '91%'}
    if v == 'probs':
        return {'age_probabilities': {'13-17': 0.1, '18-24': 0.6, '25-34': 0.3},
                'emotion_probabilities': [{'label': e, 'score': 0.7}, {'label': 'neutral' if e != 'neutral' else 'joy', 'score': 0.3}]}
    if v == 'malformed':
        return {'prediction': 'something', 'ok': True}
    return {}

@app.post('/age/predict')
def age(r: Req): return {'age_group': '50+', 'confidence': 0.55}

@app.post('/emotion/predict')
def emotion(r: Req): return {'emotion': emo(r.text), 'confidence': 0.77}
