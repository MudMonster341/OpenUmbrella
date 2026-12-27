import sys,numpy as np,json
from PIL import Image
w=sys.argv[1]; frames=[int(x) for x in sys.argv[3].split(',')]; sc=int(sys.argv[4]) if len(sys.argv)>4 else 2
raw=np.fromfile(w+'/M3_frames.bin',np.uint8).reshape(-1,480,270,3)
box=(20,170,270,440) if len(sys.argv)<=5 else tuple(int(v) for v in sys.argv[5].split(','))
ts=[Image.fromarray(raw[f]).crop(box).resize(((box[2]-box[0])*sc,(box[3]-box[1])*sc),Image.NEAREST) for f in frames]
cols=3 if len(ts)>3 else len(ts); rows=(len(ts)+cols-1)//cols
s=Image.new('RGB',(cols*ts[0].width,rows*ts[0].height))
for i,t in enumerate(ts): s.paste(t,((i%cols)*t.width,(i//cols)*t.height))
s.save(sys.argv[2])
