"""Presses the chosen takes into audio/songs: trimmed, evened out in loudness, and small enough to carry in a phone app.

  python3 tools/songs/press.py TAKES

Needs ffmpeg.
"""
import json, pathlib, subprocess, sys

here = pathlib.Path(__file__).parent
out = here.parent.parent / 'audio' / 'songs'
out.mkdir(parents=True, exist_ok=True)
for name, song in json.loads((here / 'songs.json').read_text()).items():
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,afade=t=in:d=0.6,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f"{sys.argv[1]}/{name}-{song['take']}.wav",
                    '-af', f'{trim},loudnorm=I=-16:TP=-1.5:LRA=9', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '80k',
                    '-map_metadata', '-1', '-metadata', f"title={song['title']}", '-metadata', 'artist=ACE-Step 1.5 (AI)', out / f'{name}.mp3'], check=True)
    print(name, (out / f'{name}.mp3').stat().st_size // 1000, 'kB')
