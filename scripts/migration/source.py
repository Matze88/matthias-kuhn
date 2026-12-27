"""Daten ausschließlich aus einem lokalen, nicht versionierten Export lesen."""
import sys,re
from pathlib import Path
src=Path(sys.argv[1]).resolve()
tmp=Path(sys.argv[2]).resolve()
tmp.mkdir(exist_ok=True,parents=True)
raw=next(src.glob('*.xml')).read_bytes()
# Der Export enthält ungültige XML-Steuerzeichen in EXIF-Kamerafeldern.
bad=rb'[\x00-\x08\x0b\x0c\x0e-\x1f]'
for line in raw.split(b'\n'):
 if re.search(bad,line) and not b'<wp:meta_value>' in line:
  raise ValueError('Steuerzeichen außerhalb der Metadaten')
import glob, zipfile, re, os, csv, html, io, json
from urllib.parse import urlparse,unquote
from lxml import etree as ET
from bs4 import BeautifulSoup
root=ET.parse(io.BytesIO(re.sub(rb'[\x00-\x08\x0b\x0c\x0e-\x1f]',b' ',raw)),parser=ET.XMLParser(resolve_entities=False,no_network=True)).getroot()
ns=root.nsmap
def v(e,k):return e.findtext(k,default='',namespaces=ns) or ''
def meta(e):return {v(m,'wp:meta_key'):v(m,'wp:meta_value') for m in e.findall('wp:postmeta',ns)}
items={v(e,'wp:post_id'):dict(id=v(e,'wp:post_id'),type=v(e,'wp:post_type'),status=v(e,'wp:status'),date=v(e,'wp:post_date'),name=v(e,'wp:post_name'),title=v(e,'title'),url=v(e,'link'),content=v(e,'content:encoded'),image=v(e,'wp:attachment_url'),meta=meta(e),password=v(e,'wp:post_password'),el=e) for e in root.findall('channel/item')}
pub=[e for e in items.values() if e['status']=='publish' and e['type'] in ['page','post'] and not e['password']]
zs=[zipfile.ZipFile(f) for f in src.glob('backup*uploads*.zip')]
files={p[8:]:z for z in zs for p in z.namelist() if p.startswith('uploads/') and not p.endswith('/')}
cov=list(csv.DictReader(io.StringIO(zipfile.ZipFile(next(src.glob('*Valid*zip'))).read('Tabelle.csv').decode('utf-8-sig'))))
