# Squeakshot: cut each picked ElevenLabs tune into a seamless loop (beat-matched by onset correlation, 0.25 s
# crossfade back into the start), level to -16 dBFS RMS, stereo 96 kbps mp3 into assets/audio/music.
# python3 mloop.py rawm ../../assets/audio/music
import subprocess, numpy as np, sys, os
SR=44100
# (name, take, matcher: 'onset' = loudness flux, 'spec' = 24-band spectral flux + timbre, crossfade s)
PICK=[('music_menu','menu_1','onset',0.25),('music_meadow','meadow_1','onset',0.25),('music_house','house_1','onset',0.25),
      ('music_toys','toys_3','onset',0.25),('music_cellar','cellar_2','spec',0.25),('music_boss','boss_1','spec',1.0)]
def load(f):
    raw=subprocess.run(['ffmpeg','-v','quiet','-i',f,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32).copy().reshape(-1,2)
def onset(x,hop=441):
    n=len(x)//hop; fr=x[:n*hop].reshape(n,hop)
    e=np.log(np.sqrt((fr**2).mean(1))+1e-4); return np.maximum(0,np.diff(e,prepend=e[0]))[:,None]
def feats(x,hop=441,nfft=2048):
    # per 10 ms frame: onset strength in 24 log-spaced bands (spectral flux), so the match follows rhythm AND harmony
    n=(len(x)-nfft)//hop; win=np.hanning(nfft)
    idx=np.arange(nfft)[None,:]+hop*np.arange(n)[:,None]
    S=np.abs(np.fft.rfft(x[idx]*win,axis=1))
    edges=np.unique(np.geomspace(2,nfft//2,25).astype(int))
    B=np.stack([S[:,a:b].sum(1) for a,b in zip(edges[:-1],edges[1:])],1)
    L=np.log(B+1e-3); F=np.maximum(0,np.diff(L,axis=0,prepend=L[:1]))
    return np.concatenate([F,0.5*(L-L.mean(0))],1)
src,dst=sys.argv[1],sys.argv[2]; os.makedirs(dst,exist_ok=True)
for name,take,how,xfs in PICK:
    st=load(f'{src}/{take}.mp3'); st=st[int(0.03*SR):]; x=st.mean(1)
    env=feats(x) if how=='spec' else onset(x); hop=441; L=int(6*SR/hop); a=int(4*SR/hop)   # match the 6 s that start 4 s in
    ref=env[a:a+L]; ref=(ref-ref.mean())/(ref.std()+1e-9)
    hi=min(len(env)-L-10, int(53*SR/hop)); best=(-9,0)
    for p in range(int(30*SR/hop), hi):
        w=env[p:p+L]; c=((w-w.mean())/(w.std()+1e-9)*ref).mean()
        if c>best[0]: best=(c,p)
    c,p=best; start=a*hop; cut=p*hop          # loop = [start, cut) so the end flows back into 4 s in
    xf=int(xfs*SR); k=np.linspace(0,1,xf)[:,None]
    y=st[start:cut].copy(); y[:xf]=st[start:start+xf]*np.sqrt(k)+st[cut:cut+xf]*np.sqrt(1-k)
    rms=np.sqrt((y*y).mean()); y*=10**(-16/20)/rms; y=np.clip(y,-0.99,0.99)
    out=f'{dst}/{name}.mp3'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-b:a','96k',out],input=y.astype(np.float32).tobytes(),check=True)
    print(f'{name:13s} {take:9s} {how:5s} loop {len(y)/SR:5.2f}s corr {c:.2f} {os.path.getsize(out)//1024} KB')
