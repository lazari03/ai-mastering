"""Beat tracking with bounded memory.

librosa.beat.beat_track estimates the tempo from a tempogram of the whole
song: (8 s of onset lags) x (onset frames), as float64 plus the complex FFT
behind it. Both dimensions grow with the sample rate, so the cost is
quadratic in it: a 5-minute 96 kHz track peaked at 5.3 GB here, against
about 3.3 GB for the next largest stage, and was OOM-killed on an 8 GB host.

Only the tempogram's mean over time is ever used. This accumulates that mean
in blocks; the windowing, padding and normalisation are librosa's own.
"""

from __future__ import annotations

import librosa
import numpy as np

HOP = 512
AC_SIZE_S = 8.0  # librosa.feature.tempo's default lag window
BLOCK_FRAMES = 2048


def mean_tempogram(onset_envelope: np.ndarray, win_length: int, block_frames: int = BLOCK_FRAMES) -> np.ndarray:
    """mean(librosa.feature.tempogram(...), axis=-1, keepdims=True)."""
    n = onset_envelope.shape[-1]
    padded = np.pad(onset_envelope, win_length // 2, mode="linear_ramp", end_values=0)
    total = np.zeros(win_length, dtype=np.float64)
    for start in range(0, n, block_frames):
        stop = min(start + block_frames, n)
        block = librosa.feature.tempogram(
            onset_envelope=padded[start : stop + win_length - 1], hop_length=HOP, win_length=win_length, center=False
        )
        # An odd win_length pads one frame short; librosa drops it too.
        total += block[:, : stop - start].sum(axis=-1)
    frames = min(n, padded.shape[-1] - win_length + 1)
    return (total / frames)[:, np.newaxis]


def beat_track_low_memory(mono: np.ndarray, sr: int) -> tuple[np.ndarray | float, np.ndarray]:
    """Drop-in for librosa.beat.beat_track(y=mono, sr=sr)."""
    onset_envelope = librosa.onset.onset_strength(y=mono, sr=sr, hop_length=HOP, aggregate=np.median)
    if not onset_envelope.any():
        return 0.0, np.array([], dtype=int)
    win_length = int(librosa.time_to_frames(AC_SIZE_S, sr=sr, hop_length=HOP))
    tempo = librosa.feature.tempo(tg=mean_tempogram(onset_envelope, win_length), sr=sr, hop_length=HOP)
    return librosa.beat.beat_track(onset_envelope=onset_envelope, sr=sr, hop_length=HOP, bpm=tempo)
