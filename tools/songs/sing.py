"""Records the songs on Human FM. The words are in songs.json; the band and the singers are ACE-Step 1.5,
an open music model (MIT) that runs on an ordinary computer in a few minutes a song.

  python3 tools/songs/sing.py MODEL TAKES [song ...] [--takes 1,2,3]

MODEL is a copy of huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers. Takes land in TAKES as
<song>-<take>.wav. Pick one, put its number in songs.json, then press it with press.py.
"""
import argparse, json, pathlib, time
import soundfile, torch
from diffusers import AceStepPipeline

ask = argparse.ArgumentParser()
ask.add_argument('model'); ask.add_argument('takes_dir'); ask.add_argument('songs', nargs='*')
ask.add_argument('--takes', help='which takes to record; the chosen one if left out')
ask = ask.parse_args()
songs = json.loads(pathlib.Path(__file__).with_name('songs.json').read_text())
out = pathlib.Path(ask.takes_dir); out.mkdir(parents=True, exist_ok=True)

band = AceStepPipeline.from_pretrained(ask.model, torch_dtype=torch.bfloat16)
band.vae.to(torch.float32)
band.vae.enable_tiling()

takes = [int(n) for n in ask.takes.split(',')] if ask.takes else None
for n in takes or [0]:
    for name in ask.songs or songs:
        song = songs[name]; take = n or song['take']; began = time.time()
        if (out / f'{name}-{take}.wav').exists(): continue
        notes = band(prompt=song['style'], lyrics=song['lyrics'], audio_duration=song['seconds'], bpm=song['bpm'],
                     keyscale=song['key'], timesignature='4', vocal_language='en', guidance_scale=1.0,
                     generator=torch.Generator().manual_seed(take), output_type='latent').audios
        with torch.no_grad():       # the last step needs finer numbers than the rest, so it is done here
            sound = band.vae.decode(notes.float().transpose(1, 2)).sample[0]
        sound *= 0.89 / sound.abs().max()
        soundfile.write(out / f'{name}-{take}.wav', sound.T.numpy(), band.sample_rate)
        print(f'{name} take {take}: {time.time() - began:.0f}s', flush=True)
