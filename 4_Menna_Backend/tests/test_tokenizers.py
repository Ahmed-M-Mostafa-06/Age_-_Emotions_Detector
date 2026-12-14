"""Tests for the pure-Python BERT / RoBERTa tokenizers (the replacement for tensorflow-text).

Tiny synthetic vocabularies are built on the fly, so no model files are needed.
Set AED_TEST_MODELS_DIR=/path/to/models to also run the check against the real vocabularies."""
import json
import os
from pathlib import Path

import pytest

from app.services.subword_tokenizers import (
    BertEncoder, ByteLevelBPE, RobertaEncoder, WordPieceTokenizer, _byte_to_unicode, load_encoder,
)

BERT_VOCAB = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", "hello", "world", "##s", "!", "play", "##ing", "i", "é", "e"]


@pytest.fixture()
def bert_vocab(tmp_path):
    f = tmp_path / "vocabulary.txt"
    f.write_text("\n".join(BERT_VOCAB) + "\n", encoding="utf-8")
    return f


def test_wordpiece_basic(bert_vocab):
    tok = WordPieceTokenizer(bert_vocab)
    v = tok.vocab
    assert tok.encode("Hello worlds!") == [v["hello"], v["world"], v["##s"], v["!"]]   # lowercased, ## pieces
    assert tok.encode("playing") == [v["play"], v["##ing"]]
    assert tok.encode("zzzz") == [v["[UNK]"]]                      # no match -> whole word is [UNK]
    assert tok.encode("hello!!") == [v["hello"], v["!"], v["!"]]   # punctuation is split off


def test_wordpiece_accents_flag(bert_vocab):
    v = WordPieceTokenizer(bert_vocab).vocab
    assert WordPieceTokenizer(bert_vocab, strip_accents=False).encode("é") == [v["é"]]
    assert WordPieceTokenizer(bert_vocab, strip_accents=True).encode("é") == [v["e"]]


def test_bert_encoder_shapes_and_truncation(bert_vocab):
    enc = BertEncoder(WordPieceTokenizer(bert_vocab), seq_len=8)
    out = enc("hello world")
    assert out["token_ids"].shape == out["padding_mask"].shape == out["segment_ids"].shape == (1, 8)
    assert out["token_ids"][0].tolist() == [2, 4, 5, 3, 0, 0, 0, 0]     # [CLS] hello world [SEP] pad...
    assert out["padding_mask"][0].tolist() == [1, 1, 1, 1, 0, 0, 0, 0]
    assert out["segment_ids"].sum() == 0
    long = enc("hello " * 50)["token_ids"][0].tolist()
    assert len(long) == 8 and long[0] == 2 and long[-1] == 3             # truncated but still [CLS] ... [SEP]


@pytest.fixture()
def bpe_files(tmp_path):
    table = _byte_to_unicode()
    vocab = {"<s>": 0, "<pad>": 1, "</s>": 2, "<unk>": 3}
    for ch in table.values():
        vocab[ch] = len(vocab)
    merges = [("h", "e"), ("he", "l"), ("hel", "l"), ("hell", "o")]
    for a, b in merges:
        vocab[a + b] = len(vocab)
    (tmp_path / "vocabulary.json").write_text(json.dumps(vocab), encoding="utf-8")
    (tmp_path / "merges.txt").write_text("#version: 0.2\n" + "\n".join(f"{a} {b}" for a, b in merges) + "\n", encoding="utf-8")
    return tmp_path / "vocabulary.json", tmp_path / "merges.txt", vocab


def test_bpe_merges_and_space_prefix(bpe_files):
    vf, mf, vocab = bpe_files
    tok = ByteLevelBPE(vf, mf)
    assert tok.encode("hello") == [vocab["hello"]]
    space = _byte_to_unicode()[ord(" ")]                  # "Ġ"
    assert tok.encode(" hello") == [vocab[space], vocab["hello"]]    # no merge learned for "Ġhello" in this toy vocab
    assert tok.encode("<s>") == [0]                                   # special tokens in the text stay special
    assert tok.encode("héllo") != []                                  # non-ascii is byte-encoded, never fails


def test_roberta_encoder(bpe_files):
    vf, mf, vocab = bpe_files
    enc = RobertaEncoder(ByteLevelBPE(vf, mf), seq_len=6)
    out = enc("hello")
    assert out["token_ids"][0].tolist() == [0, vocab["hello"], 2, 1, 1, 1]
    assert out["padding_mask"][0].tolist() == [1, 1, 1, 0, 0, 0]
    assert set(out) == {"token_ids", "padding_mask"}
    long = enc("hello " * 40)["token_ids"][0].tolist()
    assert len(long) == 6 and long[0] == 0 and long[-1] == 2


def test_load_encoder_reads_notebook_layout(tmp_path, bert_vocab):
    """Folder layout written by preprocessor.save_to_preset(): preprocessor/assets/tokenizer/..."""
    assets = tmp_path / "preprocessor" / "assets" / "tokenizer"
    assets.mkdir(parents=True)
    (assets / "vocabulary.txt").write_text(bert_vocab.read_text(encoding="utf-8"), encoding="utf-8")
    (tmp_path / "preprocessor" / "tokenizer.json").write_text(
        json.dumps({"config": {"lowercase": False, "strip_accents": False, "split": True,
                               "suffix_indicator": "##", "oov_token": "[UNK]"}}))
    enc = load_encoder(tmp_path, "bert", 8)
    assert enc.tok.lowercase is False                      # the setting from tokenizer.json is honoured
    assert enc("Hello")["token_ids"][0].tolist()[1] == 1   # "Hello" is not in the vocab when case is kept -> [UNK]


def test_load_encoder_missing_folder(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_encoder(tmp_path, "bert", 8)


@pytest.mark.skipif(not os.environ.get("AED_TEST_MODELS_DIR"), reason="real model folders not available")
def test_real_vocabularies_match_known_ids():
    root = Path(os.environ["AED_TEST_MODELS_DIR"])
    bert = load_encoder(root / "age_bert", "bert", 16)
    assert bert("Hello world!")["token_ids"][0][:5].tolist() == [101, 7592, 2088, 999, 102]
    roberta = load_encoder(root / "age_roberta", "roberta", 16)
    assert roberta("Hello world")["token_ids"][0][:4].tolist() == [0, 31414, 232, 2]
