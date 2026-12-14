"""
Pure-Python tokenizers for the BERT / RoBERTa models (no tensorflow-text, no TF custom ops).

WHY: the KerasHub preprocessors run tensorflow-text kernels. On Colab those kernels hit a C++
CHECK failure ("key not found: N") that aborts the whole server process (-> Cloudflare 502).
A C++ abort cannot be caught from Python, so the safe fix is to not run those kernels at all.

These classes reproduce what the saved KerasHub preprocessors do for ONE text:
    BERT:     lowercase -> split on whitespace/punctuation/CJK -> WordPiece -> [CLS] ... [SEP] -> pad
    RoBERTa:  GPT-2 style byte-level BPE -> <s> ... </s> -> pad
The settings (lowercase, ## suffix, ...) are read from the tokenizer.json that the notebook saved.
"""
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

import numpy as np


# --------------------------------------------------------------------------- BERT (WordPiece)
def _is_cjk(ch: str) -> bool:
    cp = ord(ch)
    return (0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF or 0x20000 <= cp <= 0x2A6DF
            or 0x2A700 <= cp <= 0x2EBEF or 0xF900 <= cp <= 0xFAFF or 0x2F800 <= cp <= 0x2FA1F)


def _is_punct(ch: str) -> bool:
    cp = ord(ch)
    if 33 <= cp <= 47 or 58 <= cp <= 64 or 91 <= cp <= 96 or 123 <= cp <= 126:
        return True
    return unicodedata.category(ch).startswith("P")


class WordPieceTokenizer:
    def __init__(self, vocab_file, lowercase=True, strip_accents=False, split=True,
                 suffix_indicator="##", oov_token="[UNK]", max_chars_per_word=100):
        tokens = Path(vocab_file).read_text(encoding="utf-8").split("\n")
        if tokens and tokens[-1] == "":
            tokens.pop()
        self.vocab = {tok: i for i, tok in enumerate(tokens)}
        self.lowercase, self.strip_accents, self.split = lowercase, strip_accents, split
        self.suffix, self.oov, self.max_chars = suffix_indicator, oov_token, max_chars_per_word
        self.unk_id = self.vocab[oov_token]

    def _pretokenize(self, text: str) -> list[str]:
        if self.lowercase:
            text = text.lower()
        if self.strip_accents:
            text = "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")
        if not self.split:
            return text.split()
        words, cur = [], []
        for ch in text:
            if ch.isspace():
                if cur:
                    words.append("".join(cur)); cur = []
            elif _is_punct(ch) or _is_cjk(ch):          # these chars are words of their own
                if cur:
                    words.append("".join(cur)); cur = []
                words.append(ch)
            else:
                cur.append(ch)
        if cur:
            words.append("".join(cur))
        return words

    def _wordpiece(self, word: str) -> list[int]:
        if len(word) > self.max_chars:
            return [self.unk_id]
        ids, start = [], 0
        while start < len(word):
            end, found = len(word), None
            while start < end:                            # longest match first
                piece = word[start:end]
                if start > 0:
                    piece = self.suffix + piece
                if piece in self.vocab:
                    found = self.vocab[piece]
                    break
                end -= 1
            if found is None:
                return [self.unk_id]                      # one unknown piece -> the whole word is [UNK]
            ids.append(found)
            start = end
        return ids

    def encode(self, text: str) -> list[int]:
        ids = []
        for word in self._pretokenize(text):
            ids.extend(self._wordpiece(word))
        return ids


class BertEncoder:
    """Text -> {token_ids, padding_mask, segment_ids}, each shape (1, seq_len), like the saved preprocessor."""

    def __init__(self, tokenizer: WordPieceTokenizer, seq_len: int):
        self.tok, self.seq_len = tokenizer, seq_len
        self.cls, self.sep, self.pad = (tokenizer.vocab["[CLS]"], tokenizer.vocab["[SEP]"], tokenizer.vocab["[PAD]"])

    def __call__(self, text: str) -> dict[str, np.ndarray]:
        ids = [self.cls] + self.tok.encode(text)[: self.seq_len - 2] + [self.sep]
        n = len(ids)
        ids += [self.pad] * (self.seq_len - n)
        mask = [1] * n + [0] * (self.seq_len - n)
        return {
            "token_ids": np.array([ids], dtype="int32"),
            "padding_mask": np.array([mask], dtype="int32"),
            "segment_ids": np.zeros((1, self.seq_len), dtype="int32"),
        }


# --------------------------------------------------------------------------- RoBERTa (byte-level BPE)
@lru_cache(maxsize=1)
def _byte_to_unicode() -> dict[int, str]:
    """GPT-2's reversible byte -> printable unicode char table."""
    bs = list(range(33, 127)) + list(range(161, 173)) + list(range(174, 256))
    cs, n = bs[:], 0
    for b in range(256):
        if b not in bs:
            bs.append(b)
            cs.append(256 + n)
            n += 1
    return dict(zip(bs, map(chr, cs)))


# GPT-2 pre-tokenizer written with the stdlib `re` (\p{L} ~ [^\W\d_], \p{N} ~ \d)
_GPT2_SPLIT = re.compile(
    r"'s|'t|'re|'ve|'m|'ll|'d| ?[^\W\d_]+| ?\d+| ?(?:[^\s\w]|_)+|\s+(?!\S)|\s+"
)


class ByteLevelBPE:
    def __init__(self, vocab_file, merges_file, add_prefix_space=False,
                 unsplittable=("<s>", "<pad>", "</s>", "<mask>")):
        self.vocab = json.loads(Path(vocab_file).read_text(encoding="utf-8"))
        lines = Path(merges_file).read_text(encoding="utf-8").split("\n")
        merges = [tuple(l.split(" ")) for l in lines if l and not l.startswith("#version")]
        self.ranks = {pair: i for i, pair in enumerate(merges)}
        self.add_prefix_space = add_prefix_space
        self.special = {t: self.vocab[t] for t in unsplittable if t in self.vocab}
        self._special_re = re.compile("(" + "|".join(re.escape(t) for t in self.special) + ")") if self.special else None
        self._bpe = lru_cache(maxsize=50000)(self._bpe_uncached)

    def _bpe_uncached(self, token: str) -> tuple[str, ...]:
        parts = list(token)
        while len(parts) > 1:
            pairs = [(parts[i], parts[i + 1]) for i in range(len(parts) - 1)]
            best = min(pairs, key=lambda p: self.ranks.get(p, float("inf")))
            if best not in self.ranks:
                break
            merged, i = [], 0
            while i < len(parts):
                if i < len(parts) - 1 and (parts[i], parts[i + 1]) == best:
                    merged.append(parts[i] + parts[i + 1]); i += 2
                else:
                    merged.append(parts[i]); i += 1
            parts = merged
        return tuple(parts)

    def _encode_plain(self, text: str) -> list[int]:
        table, ids = _byte_to_unicode(), []
        for piece in _GPT2_SPLIT.findall(text):
            mapped = "".join(table[b] for b in piece.encode("utf-8"))
            for sub in self._bpe(mapped):
                ids.append(self.vocab[sub])
        return ids

    def encode(self, text: str) -> list[int]:
        if self.add_prefix_space and not text.startswith(" "):
            text = " " + text
        if not self._special_re:
            return self._encode_plain(text)
        ids = []
        for chunk in self._special_re.split(text):
            if chunk in self.special:
                ids.append(self.special[chunk])
            elif chunk:
                ids.extend(self._encode_plain(chunk))
        return ids


class RobertaEncoder:
    """Text -> {token_ids, padding_mask}, each shape (1, seq_len)."""

    def __init__(self, tokenizer: ByteLevelBPE, seq_len: int):
        self.tok, self.seq_len = tokenizer, seq_len
        self.start, self.pad, self.end = (tokenizer.vocab["<s>"], tokenizer.vocab["<pad>"], tokenizer.vocab["</s>"])

    def __call__(self, text: str) -> dict[str, np.ndarray]:
        ids = [self.start] + self.tok.encode(text)[: self.seq_len - 2] + [self.end]
        n = len(ids)
        ids += [self.pad] * (self.seq_len - n)
        mask = [1] * n + [0] * (self.seq_len - n)
        return {"token_ids": np.array([ids], dtype="int32"), "padding_mask": np.array([mask], dtype="int32")}


# --------------------------------------------------------------------------- loader
def _find(root: Path, name: str) -> Path | None:
    hits = sorted(root.rglob(name))
    return hits[0] if hits else None


def load_encoder(model_dir, kind: str, seq_len: int):
    """Build the encoder from the preprocessor/ folder that the notebook saved next to model.keras."""
    pre = Path(model_dir) / "preprocessor"
    if not pre.exists():
        raise FileNotFoundError(f"Missing {pre} (needed for the {kind} tokenizer)")
    tok_cfg_file = _find(pre, "tokenizer.json")
    cfg = json.loads(tok_cfg_file.read_text(encoding="utf-8")).get("config", {}) if tok_cfg_file else {}

    if kind == "bert":
        vocab = _find(pre, "vocabulary.txt")
        if vocab is None:
            raise FileNotFoundError(f"vocabulary.txt not found under {pre}")
        tok = WordPieceTokenizer(
            vocab, lowercase=cfg.get("lowercase", True), strip_accents=cfg.get("strip_accents", False),
            split=cfg.get("split", True), suffix_indicator=cfg.get("suffix_indicator", "##"),
            oov_token=cfg.get("oov_token", "[UNK]"),
        )
        return BertEncoder(tok, seq_len)
    if kind == "roberta":
        vocab, merges = _find(pre, "vocabulary.json"), _find(pre, "merges.txt")
        if vocab is None or merges is None:
            raise FileNotFoundError(f"vocabulary.json / merges.txt not found under {pre}")
        tok = ByteLevelBPE(vocab, merges, add_prefix_space=cfg.get("add_prefix_space", False))
        return RobertaEncoder(tok, seq_len)
    raise ValueError(f"No pure-Python tokenizer for model kind '{kind}'")
