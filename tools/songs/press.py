"""Presses the chosen takes into audio/songs: trimmed, and small enough to carry in a phone app.

  python3 tools/songs/press.py TAKES [song ...]

Every record comes out equally loud as the barn radio's little speaker plays it, which is not the same as
equally loud on a hi-fi. Needs ffmpeg.
"""
import json, pathlib, re, subprocess, sys

here = pathlib.Path(__file__).parent
out = here.parent.parent / 'audio' / 'songs'
out.mkdir(parents=True, exist_ok=True)
LOUD = -21       # LUFS, between the speaker's lowest and highest notes
HUSH = 'silenceremove=start_periods=1:start_threshold=-45dB'
TRIM = f'{HUSH},areverse,{HUSH},afade=t=in:d=0.6,areverse'

songs = json.loads((here / 'songs.json').read_text())
for name in sys.argv[2:] or songs:
    song = songs[name]
    take = ['ffmpeg', '-hide_banner', '-nostats', '-y', '-i', f"{sys.argv[1]}/{name}-{song['take']}.wav", '-ac', '1']
    heard = subprocess.run([*take, '-af', f'{TRIM},highpass=190,lowpass=4600,ebur128=framelog=quiet', '-f', 'null', '-'],
                           check=True, capture_output=True, text=True).stderr
    gain = LOUD - float(re.findall(r'I:\s+(-[\d.]+) LUFS', heard)[-1])
    subprocess.run([*take, '-v', 'error', '-af', f'{TRIM},volume={gain:.2f}dB,alimiter=limit=0.8:level=false', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '80k',
                    '-map_metadata', '-1', '-metadata', f"title={song['title']}", '-metadata', 'artist=ACE-Step 1.5 (AI)', out / f'{name}.mp3'], check=True)
    print(f"{name}: {(out / f'{name}.mp3').stat().st_size // 1000} kB, {gain:+.1f} dB")
