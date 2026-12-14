# Saved models (for running the backend on your own computer)

Copy these folders here from Google Drive → `Age & Emotion Detection/models`:

```
backend/models/
  age_roberta/      config.json, model.keras, preprocessor/
  age_bert/         config.json, model.keras, preprocessor/
  age_ml/           config.json, feature_extractors.joblib, svm.joblib   (only these 3 files are needed)
  emotion_bert/     config.json, model.keras, preprocessor/
  emotion_bilstm/   config.json, model.keras
```

`best.weights.h5` files are training checkpoints and are not needed.
The backend only **loads** these models; it never trains. A missing folder is skipped (see `/health`).
On Colab you don't need this folder: `notebooks/Run_Project_Colab.ipynb` reads the models straight from Drive.
