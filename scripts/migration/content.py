"""One-way import of the public, password-free WordPress pages and posts.

Run locally from the project root after preparing photos.json. Raw exports, form
submissions, author accounts, script bodies and plugin settings stay outside Git.
"""
from source import pub, items, root, ns, v, tmp, files, cov
from pathlib import Path
from urllib.parse import urlsplit
from bs4 import BeautifulSoup, NavigableString
from base64 import b64decode
from collections import Counter
import html, json, re

out = Path('src/content')
out.mkdir(exist_ok=True)
featured = json.loads(Path('src/data/featured.json').read_text())
photos = json.loads((tmp/'photos.json').read_text())
# Keep the reviewed archive descriptions and credits when repeating this import.
archive = out/'photos.json'
if archive.exists():
    for key, entry in json.loads(archive.read_text()).items():
        if key in photos:
            photos[key].update(alt=entry['alt'], caption=entry['caption'])
parents = {v(c,'wp:category_nicename'): v(c,'wp:category_parent')
           for c in root.findall('channel/wp:category',ns)}
aliases = {'/sport/werdegang/':'/about/', '/sport/ergebnisse/':'/about/ergebnisse/'}
# The Astro project owns these texts. Never restore WordPress tracking notices.
legal = {
    '196':'Impressum und Offenlegung für das Tourenjournal von Matthias Kuhn. Anschrift, Kontakt, Gewerbe und redaktionelle Ausrichtung.',
    '1711':'Wie das Tourenjournal mit Zugriffsdaten, Nachrichten, Fotos, deiner Merkliste und GPX-Dateien umgeht und welche Rechte du hast.',
    '6278':'Cookies und lokale Speicherung im Tourenjournal. So kannst du deine Merkliste und die Häkchen der Skipflege-Checkliste löschen.',
}
special = {'201': 'Schreib Matthias Kuhn eine Nachricht.',
           '3431':'Alle Beiträge von Matthias Kuhn im chronologischen Archiv.',
           '596':'Sabine berichtet, wie sie Matthias beim Vasalauf 2014 vom frühen Start in Sälen bis ins Ziel nach Mora betreut hat.',
           '887':'Bilder vom Vasalauf 2015 in Schweden mit der Anreise, den Skitests in Sälen und dem Serviceteam am Renntag.',
           '562':'Bilder vom Vasalauf 2014 mit der Anreise über Kiel, dem Training in Schweden und der Zielgeraden in Mora.',
           '223':'Rückblick in Bildern auf die Saison 2012/13 mit dem Ganghoferlauf und dem Achensee-3-Täler-Lauf.',
           '69':'Zum Saisonende im Engadin. Bilder von der Diavolezza, dem Piz Palü und dem Corvatsch.',
           '53':'Bilder vom Birkebeinerrennet in Norwegen mit dem Salomon-Team, den Loipen bei Sjusjøen und dem Ziel in Lillehammer.',
           '82':'Bilder von Skitouren am Hahnenkamm und am Krinnenlift mit Blick auf Gimpel und Rote Flüh.'}
guest_authors = {'596': 'Sabine', '6238': 'Matthias’ Partnerin'}
def save(name, value):
    (out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')

def clean(text):
    return ' '.join(text.split())

def attr(s, key):
    match = re.search(r'(?:^|\s)'+key+r'="([^"]*)"', s)
    return html.unescape(match[1]) if match else ''

def link(url):
    url = url.strip().replace('mailto: ', 'mailto:')
    u = urlsplit(url)
    if url == 'https://www.holmenkol.com/Cleaner/20422':
        return 'https://b2b.holmenkol.com/Cleaner/20422'
    if u.hostname in ('www.mk-newmedia.at', 'mk-newmedia.at') and u.path in ('', '/'):
        return 'https://mk-newmedia.at/'
    if u.scheme == 'http' and u.hostname in {
        'www.xc-ski.de', 'www.rad-haus.at', 'www.hotel-annelies.at', 'www.pentek-timing.at',
        'www.thomas-steurer.at', 'skatingschule.de', 'sportsoft.cz', 'www.tt.com'
    }:
        return u._replace(scheme='https').geturl()
    if u.hostname in ('matthias-kuhn.at', 'www.matthias-kuhn.at'):
        return aliases.get(u.path,u.path) + ('#'+u.fragment if u.fragment else '')
    if u.scheme in ('http','https','mailto') or url.startswith('/') and not u.netloc:
        return url
    raise ValueError(url)

def terms(item):
    result = []
    for element in item['el'].findall('category'):
        slug = element.attrib['nicename']
        tag = element.attrib['domain']=='post_tag'
        folder = 'tag/' if tag else 'category/'+(parents[slug]+'/' if parents[slug] else '')
        result.append(dict(name=element.text,path='/'+folder+slug+'/'))
    return result

def topic_for(e,plain):
    path = urlsplit(e['url']).path
    if path in featured:
        return featured[path]['cat']
    # Summer ski training and off-road rides were otherwise picked up as road cycling.
    if e['id'] in ('17', '21', '109'):
        return 'MTB'
    if e['id'] in ('24', '141', '163'):
        return 'Langlauf'
    # Race names ending in 'Lauf' can also mean cross-country ski races.
    if e['id'] in '2519 1287 1201 1167 1145 1124 930 870 851 842 660 526 445 383 223 161 159 157 149 100 97 69'.split():
        return 'Langlauf'
    if e['id'] in ('303','388','5086'):
        return 'Rennrad'
    if e['id'] in ('7','264'):
        return 'Digital'
    rules = [
        ('Digital',r'webdesign|webseite|software|homepage|wordpress|webshop|web-app'),
        ('MTB',r'\bmtb\b|mountainbike|burgenrennen'),
        ('Rennrad',r'\brad\b|radmarathon|rennrad|radfahren|bike|gravel|radtour|radclub|radsport|radsaison|radtraining|\bran\b'),
        ('Langlauf',r'ski|loipe|vasal|wasal|langlauf|loppet|skating|biathlon|könig ludwig|dolomitenlauf|marcialonga|birkebein|schnee|winter|doppelstock|tour de ski'),
        ('Laufen',r'lauf|trail|halbmarathon|rennen zu fuß'),
        ('Reisen',r'wandern|wanderung|bergtour|urlaub|reise|sonnenaufgang|fotografie|insel')
    ]
    for s in [e['title']+' '+' '.join(t['name'] for t in terms(e)),plain[:650]]:
        for topic,pattern in rules:
            if re.search(pattern,s,re.I): return topic
    return 'Sonstiges'

def external(url,label):
    return '\n<p><a href="'+html.escape(url)+'">'+html.escape(label)+' ↗</a></p>\n'

def embed(src):
    if 'youtube.com/embed/' in src:
        return external('https://www.youtube.com/watch?v='+urlsplit(src).path.split('/')[-1], 'Video auf YouTube ansehen')
    if 'strava.com/activities/' in src:
        return external(src.split('/embed/')[0], 'Aktivität auf Strava ansehen')
    if 'komoot.de/tour/' in src:
        return external(src.split('/embed')[0], 'Tour auf komoot ansehen')
    if 'route_hochwasserhilfe.kml' in src:
        return external('/wp-content/uploads/2013/06/route_hochwasserhilfe.kml','Route der Hochwasserhilfe herunterladen (KML)')
    raise ValueError(src)

def gallery(ids):
    assert ids and all(i in photos for i in ids),ids
    return '\n<album ids="'+','.join(ids)+'"></album>\n'

def source_markup(e):
    s = re.sub(r'<script\b.*?</script>', '', e['content'], flags=re.S)
    s = re.sub(r'\[fusion_code\](.*?)\[/fusion_code\]',
               lambda m: b64decode(m[1]).decode() if e['id']=='3680' else '', s, flags=re.S)
    s = re.sub(r'<iframe\b([^>]*)>.*?</iframe>',lambda m:embed(attr(m[1],'src')),s,flags=re.S)
    s = re.sub(r'\[fusion_youtube\b([^\]]*)\]',lambda m:embed('https://www.youtube.com/embed/'+attr(m[1],'id')),s)
    video = e['meta'].get('video_embed')
    if video:
        media = embed(attr(video,'src'))
        if media not in s: s += media
    s = re.sub(r'\[gallery\b([^\]]*)\]',lambda m:gallery([i.strip() for i in attr(m[1],'ids').split(',')]),s)
    s = re.sub(r'\[fusion_(gallery|slider)\b[^\]]*\](.*?)\[/fusion_\1\]',
               lambda m:gallery(re.findall(r'\bimage_id="(\d+)',m[2])),s,flags=re.S)
    def frame(m):
        key=attr(m[1],'image_id').split('|')[0]
        dest=attr(m[1],'link')
        if not dest: return gallery([key])
        return f'<p><a href="{html.escape(dest)}"><img class="wp-image-{key}" alt="{html.escape(attr(m[1],"alt"))}"/></a></p>'
    s = re.sub(r'\[fusion_imageframe\b([^\]]*)\].*?\[/fusion_imageframe\]',frame,s,flags=re.S)
    s = re.sub(r'\[fusion_button\b([^\]]*)\](.*?)\[/fusion_button\]',
               lambda m:'<p><a href="'+html.escape(attr(m[1],'link'))+'">'+m[2]+'</a></p>',s,flags=re.S)
    def counter(m):
        value = attr(m[1], 'value')
        unit = attr(m[1], 'unit')
        if unit:
            value = unit+' '+value if attr(m[1], 'unit_pos')=='prefix' else value+' '+unit
        return '<p><strong>'+html.escape(value)+'</strong> '+m[2]+'</p>'
    s = re.sub(r'\[fusion_counter_box\b([^\]]*)\](.*?)\[/fusion_counter_box\]',
               counter,s,flags=re.S)
    s = re.sub(r'\[fusion_title\b[^\]]*\](.*?)\[/fusion_title\]',lambda m:'<h2>'+m[1].strip()+'</h2>',s,flags=re.S)
    s = re.sub(r'\[caption\b[^\]]*\](.*?)\[/caption\]',r'<figure>\1</figure>',s,flags=re.S)
    s = re.sub(r'\[/?fusion_(?:builder_container|builder_row|builder_column|text|table|alert|separator|counters_box|recent_posts|blog|global)\b[^\]]*\]', '\n\n',s)
    s = re.sub(r'\[(?:contact-form-7|rcb-cookie-policy)\b[^\]]*\]','',s)
    assert not re.search(r'\[/?[a-zA-Z]',s), e['id']
    if e['id']=='1338':
        # FIS 2017CC3873RL, p. 3, bib 177, rank 100.
        s = s.replace('4h 29m 27s', '4h 19m 27s')
    return s

def convert(e):
    # Treat legacy markup as untrusted. Keep a small, explicit set of elements
    # and rebuild the attributes of every node.
    doc = BeautifulSoup('' if e['id'] in legal else source_markup(e),'html.parser')
    for el in doc.find_all(True):
        if el.name=='img':
            key = re.search(r'wp-image-(\d+)', ' '.join(el.get('class',[])))[1]
            photo = photos[key]
            alt = el.get('alt') or photo['alt'] or photo['caption'] or e['title']
            el.attrs = dict(src='/fotos/'+key+'.webp',alt=alt,width=photo['width'],height=photo['height'],loading='lazy')
            a = el.find_parent('a')
            if a and '/wp-content/uploads/' in a.get('href',''): a.unwrap()
            if not el.find_parent('a'):
                el['alt'] = photo['alt'] or alt
                a=doc.new_tag('a',href=el['src'])
                a['data-photo']=key
                el.wrap(a)
            continue
        if el.name=='a':
            dest = link(el['href'])
            el.attrs = dict(href=dest)
            if e['id']=='5612' and dest.startswith('https://'):el['rel']='sponsored nofollow'
        elif el.name=='album':
            assert re.fullmatch(r'\d+(,\d+)*',el['ids'])
            el.attrs={'ids':el['ids']}
        elif el.name in ('div','span'): el.unwrap()
        else:
            assert el.name in 'h2 h3 h4 h5 h6 blockquote cite p figure strong b br em ul li table tbody tr th td'.split(),el.name
            el.attrs = {k:v for k,v in el.attrs.items() if k in ('colspan','rowspan') and v.isdigit() or k=='id' and re.fullmatch('[a-zA-Z][a-zA-Z0-9_-]*',v)}
    for fig in doc.find_all('figure'):
        body=fig.find('a')
        caption=doc.new_tag('figcaption')
        for node in list(fig.contents):
            if node is not body: caption.append(node.extract())
        if caption.get_text(strip=True): fig.append(caption)
    # Two embedded images had their attribution in WordPress's alt field.
    for link_tag in doc.select('a[data-photo="1195"], a[data-photo="802"]'):
        key = link_tag['data-photo']
        if not photos[key]['caption']: continue
        figure = link_tag.find_parent('figure')
        if not figure:
            figure = link_tag.parent if link_tag.parent.name == 'p' else link_tag.wrap(doc.new_tag('figure'))
            figure.name = 'figure'
        caption = figure.find('figcaption')
        if caption is None:
            caption = doc.new_tag('figcaption')
            figure.append(caption)
        caption.string = photos[key]['caption']
    for album in doc.find_all('album'):
        if album.parent.name=='p' and not album.parent.get_text(strip=True):album.parent.unwrap()
        assert album.parent is doc, e['id']
    for table in doc.select('table'):
        table['class']='article-table'
        for th in table.select('th'):
            th['scope']='col'
        if e['id']=='214':
            # One season has no column headings in the old post.
            for row in table.select('tr'):
                cells=row.select('td')
                if cells:
                    assert len(cells)==4
                    for cell,label in zip(cells,['Datum','Ort','Bewerb','Platz']):
                        cell['data-label']=label
                else:
                    row['class']='result-head'
        table.wrap(doc.new_tag('div',attrs={'class':'table-scroll','tabindex':'0','role':'region','aria-label':'Tabelle'}))
    for title in doc.find_all(re.compile('^h[2-6]$')):
        if not title.get_text(strip=True):
            if title.get('id'): title.name='span'
            else: title.decompose()
    # Classic WordPress stores paragraph breaks as blank lines.
    output=[]
    inline=[]
    def flush():
        group=''.join(inline).strip()
        if group:output.append('<p>'+group+'</p>')
        inline.clear()
    for node in doc.contents:
        if isinstance(node,NavigableString):
            for part in re.split(r'(\n\s*\n)',str(node)):
                if not part.strip() and part.count('\n')>1: flush()
                else: inline.append(html.escape(part,quote=False).strip('\n').replace('\n','<br/>\n'))
        elif node.name in ('a','br','strong','b','em','span'):
            inline.append(str(node))
        else:
            flush()
            output.append(str(node))
    flush()
    doc=BeautifulSoup('\n'.join(output),'html.parser')
    toc=[]
    for h in doc.find_all(re.compile('^h[2-6]$')):
        h['id']=h.get('id') or 'abschnitt-'+str(len(toc)+1)
        h.name='h2' if h.name in ('h2','h4') else 'h3'
        toc.append(dict(id=h['id'],label=clean(h.get_text(' '))))
    blocks=[]
    for node in doc.contents:
        if not str(node).strip():continue
        if node.name=='album':
            blocks.append(dict(photos=node['ids'].split(',')))
        elif not (node.name=='p' and not node.get_text(strip=True) and not node.find('img')):
            if not blocks or 'html' not in blocks[-1]:blocks.append(dict(html=''))
            blocks[-1]['html']+=str(node)+'\n'
    path=urlsplit(e['url']).path
    plain=clean(doc.get_text(' '))
    yoast = clean(e['meta'].get('_yoast_wpseo_metadesc',''))
    if e['id'] in guest_authors:
        yoast = ''  # Use the guest perspective in the editorial teaser.
    teaser = legal.get(e['id']) or yoast or special.get(e['id']) or featured.get(path,{}).get('desc') or plain
    if len(teaser)>160: teaser=teaser[:158].rsplit(' ',1)[0].rstrip('.,:')+'…'
    cover=e['meta'].get('_thumbnail_id','')
    if not teaser:teaser='Bildergalerie – '+e['title']
    return dict(id=featured.get(path,{}).get('id','wp-'+e['id']),wpId=int(e['id']),title=e['title'],path=path,
                kind=e['type'],date=e['date'].replace(' ','T'),published=v(e['el'],'wp:post_date_gmt').replace(' ','T')+'Z',modified='2026-12-22T00:00:00Z' if e['id'] in legal else v(e['el'],'wp:post_modified_gmt').replace(' ','T')+'Z',
                description=teaser,topic=topic_for(e,plain) if e['type']=='post' else 'Seite',
                terms=terms(e),cover=cover,headings=toc,blocks=blocks,
                noindex=e['meta'].get('_yoast_wpseo_meta-robots-noindex')=='1')

docs=sorted(map(convert,pub),key=lambda d:d['date'],reverse=True)
assert Counter(d['kind'] for d in docs)=={'post':227,'page':12}
assert len({d['path'] for d in docs})==len({d['id'] for d in docs})==239
assert not set(featured)-{d['path'] for d in docs}
for d in docs:
    if d['kind']=='post' and not d['blocks']:raise ValueError(d['id'])
# Keep the original URL inventory for redirect tests, but publish only the current site.
docs = [d for d in docs if d['path'] not in {'/zinseszinsrechner/', '/p2p-kredite-vergleich-oesterreich/'}]
for d in docs:
    key = str(d['wpId'])
    if key in guest_authors:
        d['guestAuthor'] = guest_authors[key]
    if key in ('5086', '1338', '887'):
        d['modified'] = '2026-12-27T00:00:00Z'
pages = {d['path']: d for d in docs if d['kind'] == 'page'}
pages['/news/'].update(path='/journal/', title='Mein Journal',
    description='Rennberichte, Touren und Reisen von Matthias Kuhn. Finde Beiträge zu Langlauf, Rennrad, Laufen und Mountainbiken im Journal.')
home = pages['/']
about = pages['/about/']
about['blocks'].append({'html':'<h2 id="sportbilder">Unterwegs auf Ski und Rad</h2>'})
panoramas, crops = [b['photos'] for b in home['blocks'] if 'photos' in b]
mobile = {'3424':'3530', '3421':'3531', '3422':'3532', '3423':'3533'}
assert set(mobile) <= set(panoramas) and set(mobile.values()) == set(crops)
about['blocks'].append({'photos':panoramas, 'mobilePhotos':mobile})
home.update(blocks=[], headings=[], description='Touren, Rennen und Reisegeschichten von Matthias Kuhn aus Reutte.')
# Desktop and mobile show different crops of the same photograph.
for key, crop in mobile.items():
    photos[crop]['alt'] = photos[key]['alt']
save('journal.json',docs)
save('photos.json',{k:{a:x[a] for a in ('alt','caption','width','height','small')} for k,x in photos.items()})
save('indexed.json',sorted({urlsplit(x['URL']).path for x in cov}))
kml='2013/06/route_hochwasserhilfe.kml'
target=Path('public/wp-content/uploads')/kml
target.parent.mkdir(parents=True,exist_ok=True)
target.write_bytes(files[kml].read('uploads/'+kml).replace(b'\r\n',b'\n'))
print(len(docs),'entries,',len(photos),'photos,',sum('photos' in b for d in docs for b in d['blocks']),'albums')
