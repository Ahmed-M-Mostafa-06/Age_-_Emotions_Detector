# Age & Emotion Detector

**Reading a writer's age group and emotion from text, explained by a 3D hologram assistant.**

The user types (or says) an English text. The models predict the writer's **age group** (teen 13–17 / adult 23+)
and the **emotion** of the text (happy, sad, angry, fear, or neutral when the model is unsure).
A 3D assistant, **Nour**, reads the result aloud, answers questions about it, and can be shown as a
**Pepper's-ghost hologram** on a tablet.

Natural Language Processing (ELE 265) · Faculty of Engineering, New Ismailia National University
Supervised by **Dr. Ahmed Magdy** · Teaching assistant **Eng. Mariam Abdelrahman**

![Analyze page](docs/screenshots/analyze.png)

---

## Results (test sets, used once)

| Task | Best model | Accuracy | Macro F1 |
|---|---|---|---|
| Emotion (1,934 tweets) | Ensemble: BERT + BiLSTM | **98.1%** | **0.971** |
| Age, per post (73,337 posts) | Ensemble: RoBERTa + BERT + SVM | **87.2%** | **0.854** |
| Age, per author (2,845 authors) | Ensemble: RoBERTa + BERT + SVM | **93.3%** | **0.931** |

Baseline (TF-IDF + style features, Logistic Regression): emotion 0.942 macro F1, age 0.820 per post.
All 18 runs: [`docs/results/`](docs/results) · full discussion: [`docs/NLP_Age_Emotion_Report.pdf`](docs/NLP_Age_Emotion_Report.pdf)

---

## Team and folders

| # | Member | Part | Folder |
|---|---|---|---|
| 1 | Rahma Mahmoud Mansour Abu Rawash | Data preprocessing | [`1_Rahma_Preprocessing/`](1_Rahma_Preprocessing) |
| 2 | Mariam Ahmed Mohamed Hamed | Machine learning (TF-IDF + stylometric → LogReg, SVM, RF, XGBoost) | [`2_Mariam_Machine_Learning/`](2_Mariam_Machine_Learning) |
| 3 | Ahmed Mohamed Mostafa Youssef (team lead) | Deep learning (RNN, BiLSTM, BERT, RoBERTa) and ensemble | [`3_Ahmed_Deep_Learning/`](3_Ahmed_Deep_Learning) |
| 4 | Menna Allah Fawzy Fathy Abdelmoneim | Backend API (FastAPI) | [`4_Menna_Backend/`](4_Menna_Backend) |
| 5 | Ibrahim Hany Abdelshafy Dorgham | Frontend, 3D avatar, hologram | [`5_Ibrahim_Frontend/`](5_Ibrahim_Frontend) |

```
Age_-_Emotions_Detector/
├── RUN_AGE_EMOTION.bat             ← Windows: one double-click starts everything
├── STOP_AGE_EMOTION.bat            ← stops the backend and frontend
├── backend_url.txt.example         ← rename to backend_url.txt to use a Colab backend instead
├── tools/                          ← helpers used by RUN/STOP (find models, wait, stop)
├── 1_Rahma_Preprocessing/          ← cleaning, author-based split, label mapping, EDA (notebook with outputs)
├── 2_Mariam_Machine_Learning/      ← TF-IDF + 18 style features, 4 classical models (notebook with outputs)
├── 3_Ahmed_Deep_Learning/          ← RNN, BiLSTM, BERT, RoBERTa, ensemble, comparison (notebook with outputs)
├── 4_Menna_Backend/                ← FastAPI: /predict/age, /predict/emotion, /predict/all, /health
├── 5_Ibrahim_Frontend/             ← React + Vite + Three.js app, Nour assistant, /hologram page
│   └── hologram_box/               ← pyramid box drawings and tablet dimensions
├── notebooks/
│   ├── Age_Emotion_Detector_Full_Run.ipynb    ← the whole pipeline in one notebook, with all run outputs
│   ├── Age_Emotion_Detector_FINAL_clean.ipynb ← same code without outputs (to run again on Colab)
│   └── Run_Project_Colab.ipynb                ← run the app on Colab from the saved models
└── docs/
    ├── NLP_Age_Emotion_Report.pdf             ← project report
    ├── NLP_Age_Emotion_Presentation.pptx      ← presentation
    ├── screenshots/                           ← app screenshots
    └── results/                               ← results.json of all 18 runs + confusion matrices
```

---

## How to run (Windows, one click)

**You need:** Windows 10/11, internet for the first run. The launcher installs Python 3.12 and Node.js with `winget` if they are missing.

1. **Download the project:** *Code → Download ZIP*, then extract it (do not run anything from inside the zip).
2. **Get the trained models** (they are too big for GitHub): download the team's `models` folder from Google Drive
   into `Downloads` or `Documents`. The launcher finds them and copies them to `4_Menna_Backend/models/`:
   `age_roberta`, `age_bert`, `age_ml`, `emotion_bert`, `emotion_bilstm`.
3. **AI assistant key (optional, for Nour's chat):** copy `5_Ibrahim_Frontend/env-local-template.txt` to
   `5_Ibrahim_Frontend/.env.local` and put your own free Gemini or Groq key in it. Never share or commit this file.
4. **3D avatar (optional):** put a GLB model in `5_Ibrahim_Frontend/public/models/avatar.glb` and set
   `VITE_AVATAR_MODEL_URL=/models/avatar.glb` in `5_Ibrahim_Frontend/.env`. Without it the app uses its built-in avatar.
5. **Double-click `RUN_AGE_EMOTION.bat`.**
   - First run: creates the backend environment and installs TensorFlow (5–10 min) and the frontend packages.
   - Starts the backend on `http://127.0.0.1:8010` and the app on `http://localhost:5173`, then opens the app in its own window.
6. **Stop everything:** `STOP_AGE_EMOTION.bat`.

**Hologram:** open *Hologram Studio*, connect the tablet to the same Wi-Fi (or the laptop's hotspot), scan the QR code,
tap the screen once, and place the tablet under the pyramid.

**Example texts to try**
```
ugh i am sooo mad right now. my mom took my phone away just because i got one bad grade on my math test. its so unfair, my friends all have their phones and i cant even text them about the party. school is the worst and my teacher hates me!!
```
```
I am really scared about tomorrow. My company announced layoffs this week and my manager asked to meet me first thing in the morning. With the mortgage and two kids to support, I cannot sleep tonight. I keep worrying about what happens if I lose this job.
```

### Run on Google Colab instead
Open `notebooks/Run_Project_Colab.ipynb` on Colab (T4 GPU) and *Run all*. It loads the saved models from Drive and gives a
public link for the app and for the tablet.

### Train again
Open `notebooks/Age_Emotion_Detector_FINAL_clean.ipynb` on Colab with a GPU. It needs `blogtext.csv` (Blog Authorship Corpus)
in the Drive folder `Age & Emotion Detection/Age detection/`; dair-ai/emotion is downloaded automatically.
Finished runs are skipped (`SKIP_DONE = True`).

---

## Method in short

- **Data:** Blog Authorship Corpus (age; author-disjoint 70/15/15 split, posts ≥ 30 words, teen vs adult) and
  dair-ai/emotion (joy + love → happy, sadness → sad, anger → angry, fear → fear; surprise dropped).
- **Models per task:** Logistic Regression, Linear SVM, Random Forest, XGBoost (TF-IDF + 18 stylometric features);
  Simple RNN and BiLSTM (GloVe 100-d); BERT and RoBERTa (fine-tuned); score-averaging ensemble chosen on validation macro F1.
- **Training:** square-root class weights, early stopping on validation macro F1; the test set is never used for any choice.
- **App:** FastAPI backend → React frontend → Nour (Gemini API) → hologram on a Galaxy Tab A7.

Predictions describe a piece of text, not a verified fact about a person.
