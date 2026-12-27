"""Nur aufbereitete WebP-Dateien ins versionierte Fotoarchiv schreiben."""
import json,sys,zipfile,collections
from pathlib import Path
src=Path(sys.argv[1])
years=collections.defaultdict(list)
for key,entry in json.loads((src/'sources.json').read_text()).items():
 years[entry['path'][:4]].append(key)
out=Path('media')
out.mkdir(exist_ok=True)
def write(year,n,photos):
 file=out/f'{year}-{n:02}.zip'
 with zipfile.ZipFile(file,'w') as bundle:
  for f in photos:
   bundle.writestr(zipfile.ZipInfo(f.name),f.read_bytes())
for year,keys in sorted(years.items()):
 n,size=1,0
 photos=[]
 for key in sorted(keys,key=int):
  for postfix in ['.webp','-s.webp']:
   f=src/(key+postfix)
   if size+f.stat().st_size>1_800_000 and photos:
    write(year,n,photos)
    n+=1
    photos=[];size=0
   photos.append(f)
   size+=f.stat().st_size
 if photos:write(year,n,photos)
