# 3 · Deep Learning and Ensemble — Ahmed Mohamed Mostafa Youssef (team lead)

Notebook: [`Ahmed_Deep_Learning_and_Ensemble.ipynb`](Ahmed_Deep_Learning_and_Ensemble.ipynb) (code + outputs)

- **Simple RNN / BiLSTM:** 40k-word vocabulary, GloVe 100-d embeddings, Adam 1e-3, batch 128, up to 10 epochs.
- **BERT / RoBERTa (KerasHub):** fine-tuned end to end, AdamW 2e-5, warm-up + cosine decay, batch 16.
- **Early stopping on validation macro F1** (best weights restored) and square-root class weights.
- **Ensemble:** averages the class scores of the best 2–4 of the top 6 runs; the combination is chosen on validation only.

| Model | Emotion acc. / macro F1 | Age per post acc. / macro F1 | Age per author acc. |
|---|---|---|---|
| Simple RNN | 96.12% / 0.948 | 74.65% / 0.698 | 77.68% |
| BiLSTM | 97.93% / 0.969 | 81.78% / 0.796 | 90.02% |
| BERT | 97.62% / 0.965 | 85.11% / 0.832 | 93.04% |
| RoBERTa | 97.88% / 0.969 | 86.36% / 0.845 | 93.57% |
| **Ensemble** | **98.09% / 0.971** (BERT + BiLSTM) | **87.20% / 0.854** (RoBERTa + BERT + SVM) | **93.29%** |
