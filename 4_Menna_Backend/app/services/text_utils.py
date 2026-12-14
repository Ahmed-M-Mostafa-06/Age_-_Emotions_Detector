"""
Text cleaning + stylometric features.

COPIED FROM the team notebook (Age_Emotion_Detector_FINAL.ipynb: cells 1.1 and 2.1).
Inference must use exactly the same code as training, so do not change these functions
unless the notebook changes and the models are retrained.
"""
import html
import math
import re
import string

import numpy as np


def clean_text(text):
    if not isinstance(text, str):
        return ""
    text = html.unescape(text)                                  # &amp; -> &
    text = re.sub(r"<[^>]+>", " ", text)                        # leftover html tags
    text = text.replace("urlLink", " URL ")                     # blogtext link marker
    text = re.sub(r"http\S+|www\.\S+", " URL ", text)          # real links
    text = re.sub(r"\S+@\S+\.\S+", " EMAIL ", text)            # emails
    text = re.sub(r"(URL\s*){2,}", "URL ", text)                # repeated URL tokens
    text = re.sub(r"\s+", " ", text)                            # spaces / newlines / tabs
    return text.strip()


def clean_tweet(text):
    if not isinstance(text, str):
        return ""
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"http\S+|www\.\S+", " URL ", text)
    text = re.sub(r"\S+@\S+\.\S+", " EMAIL ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def count_words(text):
    return len(text.split())



EMOTICON = re.compile(r"[:;=8][\-o\']?[)(\]\[dDpP/\\|*]")
ELONGATED = re.compile(r"(\w)\1{2,}")
FIRST_PERSON = {"i", "me", "my", "mine", "myself"}
SLANG = {"lol", "omg", "lmao", "rofl", "u", "ur", "idk", "btw", "gonna", "wanna",
         "gotta", "im", "dont", "cant", "haha", "hahaha", "xd", "plz", "pls", "thx", "cuz"}
PUNCT = set(string.punctuation)
STYLE_NAMES = [
    "log_n_words", "log_n_chars", "log_n_sentences", "log_avg_sentence_len",
    "avg_word_len", "type_token_ratio", "punct_ratio", "exclaim_per_word",
    "question_per_word", "ellipsis_per_word", "upper_ratio", "allcaps_word_ratio",
    "digit_ratio", "elongated_per_word", "emoticon_per_word", "url_per_word",
    "first_person_ratio", "slang_ratio",
]


def stylometric_features(text):
    words = text.split()
    n_words = max(len(words), 1)
    n_chars = max(len(text), 1)
    sentences = []
    for s in re.split(r"[.!?]+", text):
        if s.strip():
            sentences.append(s)
    n_sent = max(len(sentences), 1)
    clean_words = []
    for w in words:
        w = re.sub(r"[^a-z]", "", w.lower())
        if w:
            clean_words.append(w)
    n_clean = max(len(clean_words), 1)

    letters = upper = digits = punct = 0
    for ch in text:
        if ch.isalpha():
            letters += 1
            if ch.isupper():
                upper += 1
        elif ch.isdigit():
            digits += 1
        elif ch in PUNCT:
            punct += 1
    allcaps = 0
    for w in words:
        if len(w) > 1 and w.isupper() and w != "URL":
            allcaps += 1
    total_word_len = first_person = slang = 0
    for w in clean_words:
        total_word_len += len(w)
        if w in FIRST_PERSON:
            first_person += 1
        if w in SLANG:
            slang += 1

    return [
        math.log1p(len(words)), math.log1p(len(text)), math.log1p(len(sentences)),
        math.log1p(len(words) / n_sent), total_word_len / n_clean, len(set(clean_words)) / n_clean,
        punct / n_chars, text.count("!") / n_words, text.count("?") / n_words, text.count("...") / n_words,
        upper / max(letters, 1), allcaps / n_words, digits / n_chars,
        len(ELONGATED.findall(text)) / n_words, len(EMOTICON.findall(text)) / n_words,
        text.count("URL") / n_words, first_person / n_clean, slang / n_clean,
    ]


def style_matrix(df):
    rows = []
    for text in df["text"].values:
        rows.append(stylometric_features(text))
    return np.array(rows, dtype="float32")
