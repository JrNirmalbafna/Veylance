"""Video frame extraction and audio resampling contracts for preprocessing."""

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class PreprocessingSpec:
    target_fps: int = 5
    frame_width: int = 640
    frame_height: int = 640
    audio_sample_rate_hz: int = 16000
    audio_channels: int = 1


def build_ffmpeg_frame_extract_args(
    input_video: Path, output_pattern: Path, spec: PreprocessingSpec
) -> list[str]:
    """Constructs deterministic FFmpeg CLI arguments for keyframe extraction."""
    return [
        "ffmpeg",
        "-i",
        str(input_video),
        "-vf",
        f"fps={spec.target_fps},scale={spec.frame_width}:{spec.frame_height}",
        str(output_pattern),
    ]


def build_ffmpeg_audio_extract_args(
    input_video: Path, output_wav: Path, spec: PreprocessingSpec
) -> list[str]:
    """Constructs deterministic FFmpeg CLI arguments for 16kHz mono PCM extraction."""
    return [
        "ffmpeg",
        "-i",
        str(input_video),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        str(spec.audio_sample_rate_hz),
        "-ac",
        str(spec.audio_channels),
        str(output_wav),
    ]
