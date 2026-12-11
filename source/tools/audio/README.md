# Squeakshot audio (0.3.0)

All recordings come from Philip's ElevenLabs flow "Squeakshot sounds and music" (id H0xO4N5ZlNhhVFbDbFSs):
21 sound-effect nodes (eleven_text_to_sound_v3, 4 takes each) and 6 music nodes (eleven_music_v2_5, ~60 s, 4 takes;
2 toy-room takes failed). Session ids per node are in sessions.txt; the prompts are on the flow.

1. Download every take into raw/<name>_<n>.mp3 (effects) and rawm/<track>_<n>.mp3 (music). Not committed (~20 MB).
2. `python3 an.py 'raw/*.mp3'` prints onset, peak, end and loudness for each take; `python3 mscan.py` prints 5 s loudness
   steps for the tunes (pick steady ones without long intros).
3. `python3 proc.py raw ../../assets/audio/sfx` trims, fades, levels each picked take to the peak of the made-in-code
   sound it replaces and caps its length (fast-firing guns stay short). Picks are in PICK at the top.
4. `python3 mloop.py rawm ../../assets/audio/music` finds where each tune comes back round to its start (onset or
   spectral-flux matching over 6 s), crossfades the end into the start and levels to -16 dBFS. Picks in PICK.
Needs ffmpeg + numpy.
