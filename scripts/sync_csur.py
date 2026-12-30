"""Synchronize the public companion with compiled acmart main and supplement files."""
import re,json,sys,shutil,html
from pathlib import Path
from collections import defaultdict
from pylatexenc.latex2text import LatexNodes2Text
from export_data import field, safe_link
from export_references import HEADING,CITE
paper=Path(sys.argv[1])
dist=Path(__file__).resolve().parents[1]/'dist'
def read(path):return (dist/path).read_text(encoding='utf8')
def save(path,text): (dist/path).write_text(text,encoding='utf8')
def clean(text):return ' '.join(LatexNodes2Text().latex_to_text(text).split())
def esc(text):return html.escape(str(text))
def keys(src):return re.findall(r'^@\w+\{([^,]+),',src,re.M)
def aux(job):
 a=(paper/'build'/f'{job}.aux').read_text(encoding='utf8')
 return dict(re.findall(r'\\bibcite\{([^}]+)\}\{\{(\d+)',a))
main,sup=aux('main'),aux('supplement')
labels={k:[prefix+ref[k] for ref,prefix in [(main,'M'),(sup,'S')] if k in ref] for k in main|sup}
# Preserve existing URLs even when the manuscript renumbers references.
ids_path=Path(__file__).with_name('reference-ids.json')
ids=json.loads(ids_path.read_text()) if ids_path.exists() else {k:i for i,k in enumerate(keys(read('data/references.bib')),1)}
for k in labels:
 if k not in ids:ids[k]=max(ids.values())+1
ids_path.write_text(json.dumps(ids,indent=2)+'\n')
order=sorted(labels,key=lambda k:(k not in main,int(main[k] if k in main else sup[k])))
entries={k:full for full,k in re.findall(r'(^@\w+\{([^,]+),.*?^\})',(paper/'references.bib').read_text(encoding='utf8'),re.M|re.S)}
meta={}
for k in order:
 get=lambda name:field(entries[k],name)
 doi=get('doi')
 url=safe_link('https://doi.org/'+doi) if doi else safe_link(get('url'))
 title=clean(get('title'))
 au=clean(get('author')).split(' and ')
 authors=', '.join(' '.join(reversed(n.split(', ',1))) for n in au[:4])+(', et al.' if len(au)>4 else '')
 venue=clean(get('journal') or get('booktitle') or get('publisher') or get('archivePrefix'))
 assert title and authors and get('year'),k
 meta[ids[k]]=dict(title=title,authors=authors,venue=venue,year=get('year'),url=url or '')
sections=defaultdict(set)
chapters={}
for sub,prefix in [('sections',''),('supplement','S')]:
 count=[0,0,0]
 for file in sorted((paper/sub).glob('[0-9][0-9].tex')):
  text=re.sub(r'(?<!\\)%.*','',file.read_text(encoding='utf8'))
  hs=list(HEADING.finditer(text))
  for i,h in enumerate(hs):
   rank=('section','subsection','subsubsection').index(h[1])
   count[rank]+=1
   count[rank+1:]=[0]*(2-rank)
   if rank==0:chapters[prefix+str(count[0])]=clean(h[2])
   frag=text[h.end():hs[i+1].start() if i+1<len(hs) else None]
   cited={k.strip() for grp in CITE.findall(frag) for k in grp.split(',') if k.strip() in labels}
   for j in range(rank+1):sections[prefix+'.'.join(map(str,count[:j+1]))].update(cited)
assert set.union(*[sections[c] for c in chapters if c.startswith('S')])==set(sup)
assert set.union(*[sections[c] for c in chapters if not c.startswith('S')])==set(main)
cards=[]
for k in order:
 n=ids[k]
 m=meta[n]
 tag=' '.join(labels[k])
 where=' '.join(c for c in chapters if k in sections[c])
 link=f' <a class="text-link" target="_blank" rel="noopener noreferrer" href="{esc(m["url"])}">Source record</a>' if m['url'] else ''
 cards.append(f'<li id="ref-{n}" data-cites="{tag}" class="reference-entry" data-chapters="{where}" tabindex="-1"><span class="reference-id">'+ '<br>'.join(labels[k])+f'</span><div><h2>{esc(m["title"])}</h2><p>{esc(m["authors"])}</p><p>{esc(m["venue"])} · {m["year"]}{link}</p></div></li>')
s=read('references.html')
s=re.sub(r'(<h1>References</h1>).*?(<div class="controls reference-controls">)',rf'\1<p>{len(order)} distinct works. M refers to the main article ({len(main)} references) and S to the supplement ({len(sup)} references). For example, M25 and S25 correspond to reference 25 in their respective PDFs. Shared works show both numbers.</p>\2',s,flags=re.S)
s=re.sub(r'(<select id="reference-chapter">).*?</select>',r'\1<option value="">All chapters</option>'+''.join(f'<option value="{c}">§{c} {esc(t)}</option>' for c,t in chapters.items())+'</select>',s)
s=re.sub(r'(<ol class="reference-list">).*?</ol>',lambda m:m[1]+'\n'+'\n'.join(cards)+'\n</ol>',s,flags=re.S)
s=re.sub(r'>\d+ references</p>',f'>{len(order)} references</p>',s)
aliases={r['ref']:r['name'] for r in json.loads(read('data/timeline.js').split(' = ')[1].strip(';\n'))['rows']}
aliases.update({r['reference_number']:r['name'] for r in json.loads(read('data/survey.json'))['methods']})
aliases[ids['pan2026loopmap']]='LoopMap'
for num,name in aliases.items():
 s=s.replace(f'id="ref-{num}"',f'id="ref-{num}" data-method="{esc(name)}"')
save('references.html',s)
save('data/references.bib','\n\n'.join(entries[k] for k in order)+'\n')
s=re.sub(r'<details class="chapter-citations">.*?</details>','',read('chapters.html'),flags=re.S)
def insert(m):
 c=m[2].replace('-','.')
 ref=sup if c.startswith('S') else main
 pref='S' if ref is sup else 'M'
 cited=sorted(sections[c], key=lambda k:int(ref[k]))
 links=' '.join(f'<a href="references.html#ref-{ids[k]}">[{pref}{ref[k]}]</a>' for k in cited)
 return m[1]+(f'<details class="chapter-citations"><summary>Cited references ({len(cited)})</summary><p>{links}</p></details>' if links else '')+'</section>'
s=re.sub(r'(<section id="section-(S?[\d-]+)"[^>]*>.*?)</section>',insert,s,flags=re.S)
save('chapters.html',s)
data=json.loads(read('data/survey.json'))
for r in data['methods']:
 m=meta[r['reference_number']]
 r.update(title=m['title'],year=m['year'],venue=m['venue'],paper=m['url'] or r['paper'])
for r in data['datasets']:
 assert all(n in meta for n in r['reference_numbers'])
for r in data['results']:assert r['reference_number'] in meta
save('data/survey.json',json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
tl=json.loads(read('data/timeline.js').split(' = ')[1].strip(';\n'))
rows=[r for r in tl['rows'] if r['name']!='LoopMap']
row=next(r for r in rows if r['name']=='Wid3R')
rows.insert(rows.index(row)+1,dict(row,name='LoopMap',venue='',ref=ids['pan2026loopmap'],y=round(row['y']+14.32,2),featured=True,measured='',settings=[]))
for r in rows:
 m=meta[r['ref']]
 r.update(title=m['title'],authors=m['authors'],url=m['url'] or r.get('url'))
tl['rows']=rows
save('data/timeline.js','// Generated by scripts/sync_csur.py\nwindow.surveyTimeline = '+json.dumps(tl,ensure_ascii=False,separators=(',',':'))+';\n')
save('data/citations.js','window.citationLabels = '+json.dumps({ids[k]:' / '.join(labels[k]) for k in order})+';\n')
for src,dest in [('prediction_timeline','prediction-timeline'),('figure7_tradeoffs','tradeoffs')]:
 shutil.copyfile(paper/f'figures/{src}.pdf',dist/f'media/{dest}.pdf')
print(len(main),len(sup),len(order),len(rows),labels['pan2026loopmap'],chapters)


# Derive the table guide from the same LaTeX labels used in the PDFs.
targets={'survey-perspectives':'1','notation':'2','prediction-units':'2-3','boundary-cases':'4-5','paired':'5-5','unit-cost':'5-5-5','application-demands':'6-1'}
tables={}
for job in ('main','supplement'):
 aux_text=(paper/'build'/f'{job}.aux').read_text(encoding='utf8')
 for k,n,page,title in re.findall(r'^\\newlabel\{tab:([^}]+)\}\{\{([^}]+)\}\{(\d+)\}\{(.*?)\}\{table[.]',aux_text,re.M):
  tables[k]=(n,page,clean(title))
assert len(tables)==18
s=read('chapters.html')
s=re.sub(r'<p class="paper-table".*?</p>','',s)
by_chapter=defaultdict(list)
for k,(n,page,title) in tables.items():
 group=targets.get(k,'S6' if k=='published-ablations' else 'S4')
 by_chapter[group].append(f'<p class="paper-table" id="table-{n}"><strong>Table {n}</strong> &middot; {esc(title.split(". ")[0].rstrip("."))} <small>({ "Supplement" if n.startswith("S") else "Main article" }, p. {page})</small></p>')
for group,lines in by_chapter.items():
 pattern=r'(<section id="section-'+group+r'".*?</p>)'
 s,num=re.subn(pattern,lambda m:m[1]+''.join(lines),s,count=1,flags=re.S)
 assert num==1,group
s=re.sub(r'Published decoder ablations are summarized in supplementary Table S\d+\.',f'Published decoder ablations are summarized in supplementary Table {tables["published-ablations"][0]}.',s)
s=re.sub(r'Explains the selection of examples for Figure 2\..*?</p>',f'Explains how the examples in Figure 2 were selected and applies the perspectives in main Table {tables["survey-perspectives"][0]} to four Gaussian decoders. The original studies report separate ablations for UniSplat, VolSplat and ZipSplat.</p>',s)
save('chapters.html',s)
for entry in [*data['methods'],*data['results'],*data['datasets']]:
 nums=entry.get('reference_numbers') or [entry['reference_number']]
 entry['citations']=[dict(main=main.get(k),supplement=sup.get(k)) for i in nums for k in [next(k for k,v in ids.items() if v==i)]]
save('data/survey.json',json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')

