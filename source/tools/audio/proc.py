# Squeakshot: trim, level and encode the picked ElevenLabs takes into assets/audio/sfx (mono 64 kbps mp3).
# python3 proc.py raw ../../assets/audio/sfx     (raw = the downloaded takes, <name>_<take>.mp3)
import subprocess, numpy as np, sys, os
SR=44100
def load(f):
    raw = subprocess.run(['ffmpeg','-v','quiet','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32).copy()
def save(x,out,br='64k'):
    p=subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-b:a',br,'-ac','1',out],input=x.astype(np.float32).tobytes())
    assert p.returncode==0
# name: (take, peak (matches the made-in-code sound it replaces), tail kept after the sound dies away, longest length s)
PICK={
 'cork':('cork_1',0.6,0.06,0.35), 'pea':('pea_1',0.4,0.05,0.25), 'seed':('seed_4',0.75,0.08,0.5),
 'bubble':('bubble_1',0.5,0.1,0.8), 'rocket':('rocket_3',0.5,0.1,0.7), 'boom':('boom_4',0.8,0.2,1.3),
 'hit':('hit_1',0.4,0.04,0.2), 'pop':('pop_3',0.5,0.05,0.3), 'popBig':('popBig_2',0.75,0.15,0.8),
 'level':('level_3',0.65,0.25,1.2), 'hurt':('hurt_4',0.55,0.08,0.45), 'roll':('roll_3',0.45,0.08,0.55),
 'wave':('wave_1',0.55,0.3,2.4), 'boss':('boss_3',0.6,0.25,2.0), 'slam':('slam_2',0.85,0.2,1.2),
 'spit':('spit_3',0.45,0.08,0.6), 'heal':('heal_4',0.95,0.1,0.9), 'win':('win_2',0.75,0.4,2.2),
 'lose':('lose_4',0.65,0.3,2.4), 'bonk':('bonk_2',0.45,0.05,0.3), 'card':('card_3',0.6,0.05,0.35),
 # 0.6.0: the three new guns
 'zap':('zap_4',0.45,0.05,0.45), 'squirt':('squirt_1',0.35,0.05,0.3), 'champ':('champ_3',0.75,0.12,0.9),
 # 0.8.0: the five wacky weapons
 'squawk':('squawk_3',0.5,0.06,0.6), 'pffft':('pffft_2',0.75,0.12,1.2), 'whirl':('whirl_3',0.4,0.1,0.9),
 'windup':('windup_1',0.4,0.05,0.9), 'sizzle':('sizzle_2',0.3,0.05,0.6),
}
src,dst=sys.argv[1],sys.argv[2]; os.makedirs(dst,exist_ok=True)
only=sys.argv[3].split(',') if len(sys.argv)>3 else None
for name,(take,peak,tail,mx) in PICK.items():
    if only and name not in only: continue
    f=f'{src}/{take}.mp3'
    if not os.path.exists(f): print('skip',name); continue
    x=load(f); a=np.abs(x); pk=a.max()
    on=max(0,np.argmax(a>pk*0.08)-int(0.004*SR)); x=x[on:]
    env=np.sqrt(np.convolve(x*x,np.ones(441)/441,'same')); last=len(env)-np.argmax(env[::-1]>pk*0.03)
    x=x[:min(len(x),last+int(tail*SR),int(mx*SR))]
    n=min(len(x)//3,int(0.06*SR)); x[-n:]*=np.linspace(1,0,n)**2
    n0=int(0.002*SR); x[:n0]*=np.linspace(0,1,n0)
    x=x-x.mean(); x*=peak/np.abs(x).max()
    save(x,f'{dst}/{name}.mp3'); print(f'{name:7s} {len(x)/SR:5.2f}s rms {20*np.log10(np.sqrt((x*x).mean())):6.1f} {os.path.getsize(f"{dst}/{name}.mp3")//1024}KB')
