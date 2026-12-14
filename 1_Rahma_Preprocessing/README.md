# 1 · Data Preprocessing — Rahma Mahmoud Mansour Abu Rawash

Notebook: [`Rahma_Preprocessing.ipynb`](Rahma_Preprocessing.ipynb) (code + outputs of the final Colab run)

- **Cleaning** (`clean_text`): HTML entities and tags removed, links → `URL`, e-mails → `EMAIL`, extra spaces removed. Case and punctuation are kept because they carry style.
- **Age — Blog Authorship Corpus:** ages 13–17 → `teen`, 23+ → `adult`; posts with fewer than 30 words and duplicates removed; **70/15/15 split by author** inside each age group, so no blogger appears in two splits.
- **Emotion — dair-ai/emotion:** joy + love → `happy`, sadness → `sad`, anger → `angry`, fear → `fear`, surprise dropped; official validation/test kept and removed from training.
- **EDA** of the final data, stratified sampling, square-root class weights and tokenization helpers used by Parts 2 and 3.

| Split | Age posts | Emotion tweets |
|---|---|---|
| Train | 348,746 | 380,060 |
| Validation | 68,373 (10,000 sampled for model selection) | 1,916 |
| Test | 73,337 (2,845 authors) | 1,934 |
