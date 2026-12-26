# Makes the upright start pictures (bg-*-portrait.webp) from the wide ones. Run from the project folder: python3 scripts/intro/portrait-backgrounds.py
import cv2,numpy as np,glob,os,sys
def pyr_blend(a,b,m,n=6):
  A=[a.astype(np.float32)];B=[b.astype(np.float32)];M=[m]
  for _ in range(n): A.append(cv2.pyrDown(A[-1]));B.append(cv2.pyrDown(B[-1]));M.append(cv2.pyrDown(M[-1]))
  o=A[-1]*M[-1][...,None]+B[-1]*(1-M[-1][...,None])
  for i in range(n-1,-1,-1):
    s=(A[i].shape[1],A[i].shape[0]); la=A[i]-cv2.pyrUp(A[i+1],dstsize=s); lb=B[i]-cv2.pyrUp(B[i+1],dstsize=s)
    o=cv2.pyrUp(o,dstsize=s)+la*M[i][...,None]+lb*(1-M[i][...,None])
  return np.clip(o,0,255).astype(np.uint8)
def seam(a,b,lo,hi):  # vertical cut through the overlap where both pictures agree
  e=np.abs(cv2.GaussianBlur(a,(0,0),2).astype(np.float32)-cv2.GaussianBlur(b,(0,0),2)).sum(2)[:,lo:hi]; c=e.copy(); H,W=e.shape
  for y in range(1,H):
    p=np.pad(c[y-1],1,constant_values=1e9); c[y]+=np.minimum(np.minimum(p[:-2],p[1:-1]),p[2:])
  m=np.zeros(a.shape[:2],np.float32); x=int(c[-1].argmin())
  for y in range(H-1,-1,-1):
    m[y,:lo+x]=1
    if y: l=max(0,x-1); x=l+int(c[y-1,l:x+2].argmin())
  return m
def make(f,left,right,W):  # output W wide: left part shows input from `left`, right part ends at input `right`
  im=cv2.imread(f); w=im.shape[1]; a=im[:,left:left+W]; b=im[:,right-W:right]
  return pyr_blend(a,b,seam(a,b,int(W*.28),int(W*.72)),5)
side=lambda f:(240,1720) if 'winter' in f else (290,1770)  # the snowy path is narrower: keep it under the bike
if __name__=='__main__':
  S=[]
  for f in sorted(glob.glob('static/ui/intro/bg-*.webp')):
    if 'portrait' in f: continue
    k=640; o=make(f,*side(f),k); c=(k-390)//2; S.append(o); S.append(np.full((o.shape[0],8,3),255,np.uint8))
  h=min(s.shape[0] for s in S); cv2.imwrite('portrait-check.png',np.hstack([s[:h] for s in S]))
  for f in sorted(glob.glob('static/ui/intro/bg-*.webp')):
    if 'portrait' in f: continue
    cv2.imwrite(f.replace('.webp','-portrait.webp'),make(f,*side(f),640),[cv2.IMWRITE_WEBP_QUALITY,88])
