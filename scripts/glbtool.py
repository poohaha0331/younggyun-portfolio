import json, struct
def load(path):
    raw=open(path,'rb').read(); jl=struct.unpack('<I',raw[12:16])[0]
    j=json.loads(raw[20:20+jl]); bh=20+jl
    if len(raw)<bh+8: return j, None
    bl=struct.unpack('<I',raw[bh:bh+4])[0]
    return j, bytearray(raw[bh+8:bh+8+bl])
def save(path,j,binary):
    if binary is None:
        js=json.dumps(j,separators=(',',':')).encode()
        while len(js)%4: js+=b' '
        open(path,'wb').write(struct.pack('<III',0x46546C67,2,12+8+len(js))+struct.pack('<II',len(js),0x4E4F534A)+js); return
    while len(binary)%4: binary.append(0)
    j['buffers'][0]['byteLength']=len(binary)
    js=json.dumps(j,separators=(',',':')).encode()
    while len(js)%4: js+=b' '
    out=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(binary))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(binary),0x004E4942)+bytes(binary)
    open(path,'wb').write(out)
