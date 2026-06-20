"""
Platform-only encryption for on-chain attestations.

We write business records — an exporter's credit history, an invoice, a
financing contract — to the *public* XRP Ledger so they are permanent and
tamper-evident. But the *contents* must be readable only by Float: the ledger
publicly proves an event happened (who, when, and — via the integrity hash —
over exactly which bytes) while the payload itself stays confidential. That is
the whole point of putting it on-chain rather than in one lender's private
database: a neutral, shared, immutable registry that only we can fully read.

This is a self-contained authenticated stream cipher built on the *standard
library only* (the deployment has no third-party ``cryptography`` package):

  * a 256-bit master key is derived from ``settings.PLATFORM_DATA_KEY`` (SHA-256)
  * two sub-keys (enc, mac) are derived with HMAC so one key is never reused for
    both confidentiality and authentication
  * confidentiality: an HMAC-SHA256 keystream in counter mode, XOR-ed with the
    plaintext (a standard CTR construction over a PRF)
  * integrity/authenticity: encrypt-then-MAC — HMAC-SHA256 over ``nonce||ct``,
    verified in constant time before anything is decrypted

For Mainnet, swap this for a vetted AEAD (AES-GCM / libsodium) with the key in a
KMS/HSM (see docs/07-security.md). The interface — ``encrypt`` / ``decrypt`` /
``content_hash`` — is designed to stay identical when that happens.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os

from django.conf import settings

_NONCE_LEN = 16
_TAG_LEN = 32


class DecryptionError(Exception):
    """Ciphertext failed authentication — wrong key or tampered bytes."""


def _master_key() -> bytes:
    secret = (getattr(settings, "PLATFORM_DATA_KEY", "") or "").encode("utf-8")
    return hashlib.sha256(secret).digest()


def _subkey(master: bytes, label: bytes) -> bytes:
    return hmac.new(master, label, hashlib.sha256).digest()


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        out.extend(hmac.new(enc_key, nonce + counter.to_bytes(8, "big"), hashlib.sha256).digest())
        counter += 1
    return bytes(out[:length])


def _canonical(payload: dict) -> bytes:
    """Deterministic JSON encoding — same dict always yields the same bytes."""
    return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")


def encrypt(payload: dict) -> str:
    """Encrypt a dict to a base64 token only the platform key can open."""
    master = _master_key()
    enc_key, mac_key = _subkey(master, b"float-enc"), _subkey(master, b"float-mac")
    plaintext = _canonical(payload)
    nonce = os.urandom(_NONCE_LEN)
    ciphertext = bytes(a ^ b for a, b in zip(plaintext, _keystream(enc_key, nonce, len(plaintext))))
    tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    return base64.b64encode(nonce + ciphertext + tag).decode("ascii")


def decrypt(token: str) -> dict:
    """Authenticate then decrypt a token produced by :func:`encrypt`."""
    master = _master_key()
    enc_key, mac_key = _subkey(master, b"float-enc"), _subkey(master, b"float-mac")
    raw = base64.b64decode(token)
    if len(raw) < _NONCE_LEN + _TAG_LEN:
        raise DecryptionError("ciphertext too short")
    nonce, ciphertext, tag = raw[:_NONCE_LEN], raw[_NONCE_LEN:-_TAG_LEN], raw[-_TAG_LEN:]
    if not hmac.compare_digest(tag, hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()):
        raise DecryptionError("authentication failed")
    plaintext = bytes(a ^ b for a, b in zip(ciphertext, _keystream(enc_key, nonce, len(ciphertext))))
    return json.loads(plaintext.decode("utf-8"))


def content_hash(payload: dict) -> str:
    """Stable SHA-256 over the canonical JSON — the public integrity commitment."""
    return hashlib.sha256(_canonical(payload)).hexdigest()
