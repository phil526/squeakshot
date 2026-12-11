import subprocess, numpy as np, sys, glob, os
SR=22050
def load(f):
    raw=subprocess.run(['ffmpeg','-v','quiet','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32).copy()
for f in sorted(glob.glob('rawm/*.mp3')):
    x=load(f); w=SR*5; n=len(x)//w
    r=[20*np.log10(np.sqrt((x[i*w:(i+1)*w]**2).mean())+1e-9) for i in range(n)]
    print(f'{os.path.basename(f):14s} {len(x)/SR:5.1f}s', ' '.join(f'{v:4.0f}' for v in r))
