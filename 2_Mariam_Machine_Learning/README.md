# 2 · Machine Learning — Mariam Ahmed Mohamed Hamed

Notebook: [`Mariam_Machine_Learning.ipynb`](Mariam_Machine_Learning.ipynb) (code + outputs)

- **Features (fit on train only):** word 1–2-gram TF-IDF + character 2–5-gram TF-IDF + 18 standardised stylometric features (length, punctuation, capitals, emoticons, elongated words, slang, first person, …).
- **Models:** Logistic Regression, Linear SVM, Random Forest and XGBoost (the tree models on a 300-d TruncatedSVD); every hyper-parameter tuned on validation macro F1.

| Model | Emotion acc. / macro F1 | Age acc. / macro F1 (per post) |
|---|---|---|
| Logistic Regression (baseline) | 95.50% / 0.942 | 84.32% / 0.820 |
| Linear SVM | 95.55% / 0.942 | 84.31% / 0.820 |
| XGBoost | 85.37% / 0.825 | 80.50% / 0.772 |
| Random Forest | 72.03% / 0.649 | 77.23% / 0.703 |

The linear SVM is part of the final age ensemble.
