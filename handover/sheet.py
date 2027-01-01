import sys
from PIL import Image
p,n,box,cols,out=sys.argv[1],sys.argv[2].split(','),tuple(map(int,sys.argv[3].split(','))),int(sys.argv[4]),sys.argv[5]
w,h=box[2]-box[0],box[3]-box[1]
o=Image.new('RGB',(cols*w,-(-len(n)//cols)*h))
for i,x in enumerate(n): o.paste(Image.open(f'{p}-{x}.png').convert('RGB').crop(box),((i%cols)*w,(i//cols)*h))
o.save(out)
