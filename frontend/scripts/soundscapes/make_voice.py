# Amy, the app's own voice (Amazon Polly), a little slower than in the app.
# python3 make_voice.py [sleep|future]   (no name: Low Tide)
import json,subprocess,os,html,sys
env={**os.environ,"AWS_PROFILE":"innerpause","AWS_REGION":"ap-south-1"}
name=sys.argv[1] if len(sys.argv)>1 else ""; d=f"voice-{name}" if name else "voice"; os.makedirs(d,exist_ok=True)
rate={"sleep":"76%","future":"80%"}.get(name,"80%")
for k,t in json.load(open(f"lines-{name}.json" if name else "lines.json")):
    out=f"{d}/{k}.wav"
    if not os.path.exists(out):
        s=html.escape(t,quote=False).replace(". ",'. <break time="500ms"/> ')
        subprocess.run(["aws","polly","synthesize-speech","--engine","neural","--voice-id","Amy","--language-code","en-GB","--output-format","mp3","--sample-rate","24000","--text-type","ssml","--text",f'<speak><prosody rate="{rate}">{s}</prosody></speak>',f"{d}/x.mp3"],env=env,check=True,stdout=subprocess.DEVNULL)
        trim="silenceremove=start_periods=1:start_threshold=-50dB"
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{d}/x.mp3","-af",f"{trim},areverse,{trim},areverse","-ar","44100","-ac","1",out],check=True); os.remove(f"{d}/x.mp3")
    n=subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",out],text=True).strip()
    print(k,round(float(n),1),end="  ")
print()
