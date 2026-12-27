"""Nur Medien extrahieren, auf die ein veröffentlichter Inhalt verweist."""
from source import *
photo_ids=set()
for e in pub+[items['6048']]:
 assert e['type'] in ['page','post','fusion_element']
 if e['meta'].get('_thumbnail_id'): photo_ids.add(e['meta']['_thumbnail_id'])
 body=e['content']
 for gallery in re.findall(r'\[gallery\b[^\]]*ids="([^"]+)"',body):
  photo_ids.update(i.strip() for i in gallery.split(','))
 photo_ids.update(re.findall(r'\[fusion_(?:gallery_image|slide|imageframe)\s[^\]]*?\bimage_id="(\d+)',body))
 photo_ids.update(re.findall(r'\bwp-image-(\d+)',body))
def path(key):
 return items[key]['meta']['_wp_attached_file']
def lookup(s):
 if s in files:return s
 # Ältere ZIP-Teile mit fehlendem UTF-8-Flag
 return next(p for p in files if p.encode('latin1','ignore').decode('utf8','ignore')==s)
records={}
for key in sorted(photo_ids,key=int):
 a=items[key]
 assert a['type']=='attachment' and re.fullmatch(r'20\d\d/\d\d/[^/]+\.(jpg|jpeg|webp|png)',path(key),re.I),key
 name=lookup(path(key))
 original=tmp/key
 if not original.exists():original.write_bytes(files[name].read('uploads/'+name))
 records[key]=dict(path=path(key),alt=a['meta'].get('_wp_attachment_image_alt',''),caption=v(a['el'],'excerpt:encoded'))
(tmp/'sources.json').write_text(json.dumps(records,ensure_ascii=False))
print('Verwendete Medien',len(records))
print('Mediendateien abgeglichen',sum(lookup(path(k)) is not None for k,x in items.items() if x['type']=='attachment'))

