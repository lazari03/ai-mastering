"""The block-wise beat tracker must be librosa's result, without its memory."""

from __future__ import annotations

import tracemalloc

import librosa
import numpy as np
import pytest

from ai_mastering.analysis.tempo import beat_track_low_memory, mean_tempogram


def _clicks(sr: int, seconds: float, bpm: float) -> np.ndarray:
    rng = np.random.default_rng(3)
    x = rng.normal(0.0, 0.01, int(sr * seconds)).astype(np.float32)
    hit = (rng.normal(0.0, 0.5, sr // 20) * np.exp(-np.linspace(0, 8, sr // 20))).astype(np.float32)
    for t in np.arange(0.0, seconds - 0.1, 60.0 / bpm):
        i = int(t * sr)
        x[i : i + hit.size] += hit
    return x


@pytest.mark.parametrize("sr", [44100, 48000, 88200, 96000])
@pytest.mark.parametrize("seconds,bpm", [(4.0, 120.0), (40.0, 93.0), (40.0, 141.0)])
def test_matches_librosa(sr, seconds, bpm):
    x = _clicks(sr, seconds, bpm)
    tempo, beats = librosa.beat.beat_track(y=x, sr=sr)
    got_tempo, got_beats = beat_track_low_memory(x, sr)
    np.testing.assert_allclose(np.atleast_1d(got_tempo), np.atleast_1d(tempo))
    np.testing.assert_array_equal(got_beats, beats)


def test_silence_has_no_tempo():
    tempo, beats = beat_track_low_memory(np.zeros(44100 * 4, dtype=np.float32), 44100)
    assert float(tempo) == 0.0 and beats.size == 0


def test_tempogram_memory_does_not_grow_with_length():
    def peak(frames: int) -> int:
        env = np.random.default_rng(0).random(frames).astype(np.float32)
        tracemalloc.start()
        mean_tempogram(env, 1500)
        _, p = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        return p

    assert peak(24000) < 1.3 * peak(6000)
