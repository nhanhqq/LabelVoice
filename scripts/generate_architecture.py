from pathlib import Path
import xml.etree.ElementTree as E
import base64,html,re,textwrap,json

OUT=Path(__file__).resolve().parents[1]/'docs/diagrams'
ASSETS=OUT/'assets/aws-2026'
manifest=json.loads((ASSETS/'manifest.json').read_text(encoding='utf-8'))
icons={key:(ASSETS/Path(name).name).read_text(encoding='utf-8') for key,name in manifest['files'].items()}

def generic(body):return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><g fill="none" stroke="#334155" stroke-width="4" stroke-linejoin="round">'+body+'</g></svg>'
icons['document']=generic('<path d="M20 8h38l18 18v62H20zM58 8v20h18M30 42h36M30 55h36M30 68h25"/>')
icons['barcode']=generic('<path d="M6 23V8h17M73 8h17v15M90 73v15H73M23 88H6V73M22 27v42M32 27v42M40 27v42M52 27v42M64 27v42M75 27v42"/>')
icons['speaker']=generic('<path d="M10 36h20l24-21v66L30 60H10zM65 31q18 17 0 34M75 19q30 29 0 58"/>')
icons['server']=generic('<rect x="14" y="10" width="68" height="22" rx="3"/><rect x="14" y="38" width="68" height="22" rx="3"/><rect x="14" y="66" width="68" height="22" rx="3"/><path d="M24 21h5M24 49h5M24 77h5M62 21h10M62 49h10M62 77h10"/>')
icons['external']=generic('<circle cx="48" cy="48" r="37"/><ellipse cx="48" cy="48" rx="17" ry="37"/><path d="M12 36h72M12 60h72M48 11v74"/>')

W,H=2800,1870
mx=E.Element('mxfile',host='app.diagrams.net',type='device',version='26.0.0')
page=E.SubElement(mx,'diagram',id='labelvoice-icon-architecture',name='LabelVoice AWS Architecture')
model=E.SubElement(page,'mxGraphModel',dx=str(W),dy=str(H),grid='1',gridSize='10',page='1',pageScale='1',pageWidth=str(W),pageHeight=str(H),arrows='1',connect='1',math='0',shadow='0')
root=E.SubElement(model,'root');E.SubElement(root,'mxCell',id='0');E.SubElement(root,'mxCell',id='1',parent='0')
svg=E.Element('svg',xmlns='http://www.w3.org/2000/svg',width=str(W),height=str(H),viewBox=f'0 0 {W} {H}')
defs=E.SubElement(svg,'defs');nodes={};edgecount=0;stepcount=0
def rectcell(id,value,x,y,w,h,style):
 c=E.SubElement(root,'mxCell',id=id,value=value,style=style,vertex='1',parent='1');E.SubElement(c,'mxGeometry',x=str(x),y=str(y),width=str(w),height=str(h),attrib={'as':'geometry'});return c
def st(text,x,y,w,size=17,bold=False,center=False,color='#1f2937'):
 t=E.SubElement(svg,'text',x=str(x+w/2 if center else x),y=str(y+size),fill=color,attrib={'font-family':'Arial, sans-serif','font-size':str(size),'font-weight':'700' if bold else '400','text-anchor':'middle' if center else 'start'})
 lines=[]
 for line in text.split('\n'):lines.extend(textwrap.wrap(line,max(10,int(w/(size*.53))),break_long_words=False) or [''])
 for i,line in enumerate(lines):E.SubElement(t,'tspan',x=t.get('x'),dy='0' if i==0 else str(size*1.3)).text=line
def text(id,value,x,y,w,h=55,size=17,bold=False):
 rectcell(id,html.escape(value).replace('\n','<br>'),x,y,w,h,f'text;html=1;whiteSpace=wrap;align=left;verticalAlign=top;fontFamily=Arial;fontSize={size};fontStyle={1 if bold else 0};fontColor=#1F2937;fillColor=none;strokeColor=none;')
 st(value,x,y,w,size,bold)
def frame(id,label,x,y,w,h,color='#64748b',dashed=False):
 rectcell(id,html.escape(label),x,y,w,h,f'rounded=0;html=1;fillColor=none;strokeColor={color};dashed={int(dashed)};verticalAlign=top;align=left;spacing=12;fontFamily=Arial;fontSize=20;fontStyle=1;fontColor={color};')
 attrs={'x':str(x),'y':str(y),'width':str(w),'height':str(h),'fill':'none','stroke':color,'stroke-width':'2'}
 if dashed:attrs['stroke-dasharray']='8 5'
 E.SubElement(svg,'rect',attrib=attrs);st(label,x+12,y+10,w-24,20,True,color=color)
def node(id,icon,label,x,y,w=200,size=96):
 nodes[id]=(x,y,w,165)
 rectcell(id,'',x,y,w,165,'group;')
 uri='data:image/svg+xml,'+__import__('urllib.parse',fromlist=['quote']).quote(icons[icon],safe='')
 c=rectcell(id+'-icon','',x+(w-size)/2,y,size,size,'shape=image;aspect=fixed;imageAspect=0;image='+uri+';')
 c.set('parent',id);c.find('mxGeometry').set('x',str((w-size)/2));c.find('mxGeometry').set('y','0')
 c=rectcell(id+'-label',html.escape(label).replace('\n','<br>'),0,size+9,w,60,'text;html=1;whiteSpace=wrap;align=center;verticalAlign=top;fontFamily=Arial;fontSize=17;fontColor=#111827;strokeColor=none;fillColor=none;');c.set('parent',id)
 E.SubElement(svg,'image',x=str(x+(w-size)/2),y=str(y),width=str(size),height=str(size),href=uri)
 st(label,x,y+size+9,w,17,center=True)
def edge(s,t,label='',color='#2563eb',points=None,anchors=(1,.3,0,.3),both=False,dashed=False,step=None):
 global edgecount,stepcount
 edgecount+=1; sx,sy,sw,sh=nodes[s];tx,ty,tw,th=nodes[t];a,b,c,d=anchors
 pts=[(sx+sw*a,sy+sh*b)]+(points or [])+[(tx+tw*c,ty+th*d)]
 style=f'edgeStyle=orthogonalEdgeStyle;html=1;rounded=0;strokeColor={color};strokeWidth=2;endArrow=block;startArrow={"block" if both else "none"};dashed={int(dashed)};fontFamily=Arial;fontSize=14;labelBackgroundColor=#ffffff;exitX={a};exitY={b};entryX={c};entryY={d};'
 e=E.SubElement(root,'mxCell',id=f'e{edgecount}',value=html.escape(label),style=style,edge='1',parent='1',source=s,target=t)
 g=E.SubElement(e,'mxGeometry',relative='1',attrib={'as':'geometry'})
 if points:
  ar=E.SubElement(g,'Array',attrib={'as':'points'})
  for px,py in points:E.SubElement(ar,'mxPoint',x=str(px),y=str(py))
 marker='arrow'+color[1:]
 if not any(x.get('id')==marker for x in defs):
  m=E.SubElement(defs,'marker',id=marker,viewBox='0 0 10 10',refX='9',refY='5',markerWidth='7',markerHeight='7',orient='auto-start-reverse');E.SubElement(m,'path',d='M0 0 L10 5 L0 10z',fill=color)
 attrs={'points':' '.join(f'{px},{py}' for px,py in pts),'fill':'none','stroke':color,'stroke-width':'2','marker-end':f'url(#{marker})'}
 if both:attrs['marker-start']=f'url(#{marker})'
 if dashed:attrs['stroke-dasharray']='7 5'
 E.SubElement(svg,'polyline',attrib=attrs)
 middle=pts[len(pts)//2] if len(pts)>2 else ((pts[0][0]+pts[1][0])/2,(pts[0][1]+pts[1][1])/2)
 if label:st(label,middle[0]+10,middle[1]-24,200,14,color=color)
 if step:
  stepcount+=1
  px,py=step;id=f'step{edgecount}';rectcell(id,str(stepcount),px-16,py-16,32,32,'ellipse;html=1;fillColor=#111827;strokeColor=none;fontColor=#FFFFFF;fontSize=16;fontStyle=1;')
  E.SubElement(svg,'circle',cx=str(px),cy=str(py),r='16',fill='#111827');st(str(stepcount),px-16,py-12,32,16,True,True,'#ffffff')

text('title','LabelVoice | AWS Architecture',40,25,1200,50,32,True)
text('subtitle','One-page view | Code-defined resources | Icon-first architecture',42,78,1100,35,18)
frame('aws','AWS Cloud | Production',620,235,2110,920,'#9d5b14')
frame('browser','Browser | On-device processing',35,590,530,565,'#64748b',True)
frame('operations','Monitoring',2150,300,540,530,'#b62471',True)
frame('items-frame','Logical items in one table',1470,880,590,220,'#7c3aed',True)
frame('dev-frame','Local development | Optional cloud voice',35,1260,530,320,'#64748b',True)
frame('deploy-frame','Deployment and trial stack',620,1260,2110,320,'#64748b',True)
node('client','client','LabelVoice Mobile PWA\nBarcode / OCR / Speech',120,365,260,108)
node('api','api','Amazon API Gateway\nProduction HTTP API',740,370,230,108)
node('lambda','lambda','AWS Lambda\nProduct lookup | concurrency 2',1110,650,240,108)
node('site-lambda','lambda','AWS Lambda\nWeb / PWA / OCR assets | concurrency 8',1110,330,240,96)
node('speech-lambda','lambda','AWS Lambda\nSpeech | concurrency 1',1110,930,240,88)
node('secret','secret','AWS Secrets Manager\nOptional Google TTS key',1870,660,220,80)
node('ddb','ddb','Amazon DynamoDB\nProductionCache',1605,650,240,108)
node('iam','iam','AWS IAM\nThree isolated roles',1830,370,220,100)
node('cw','cw','Amazon CloudWatch\n14-day retention',2310,355,220,96)
node('apilogs','logs','API access logs',2180,620,210,80)
node('fnlogs','logs','Lambda logs',2450,620,210,80)
node('off','external','Open Food Facts\nExternal product API',1500,30,240,92)
node('cache','items','Product cache\n7d / negative 6h',1480,935,185,68)
node('quota','items','Quota counters\nDaily / upstream',1680,935,185,68)
node('lock','items','GTIN locks\n8s lease',1870,935,185,68)
node('barcode','barcode','ZXing / BarcodeDetector\nGTIN checksum',320,675,220,78)
node('photo','document','Photo input\nCanvas crop',50,675,220,78)
node('ocr','document','Tesseract.js\nVietnamese OCR',50,945,220,78)
node('speech','speaker','Browser speech\nPause / replay / speed',320,945,220,78)
node('local','server','Local Python API\nOFF RAM cache / TTS',55,1330,215,78)
node('google','external','Google Cloud TTS\nOptional | Not AWS',320,1330,215,78)
node('cdk','cdk','AWS CDK\nDeployment tool',660,1330,180,84)
node('cfn','cfn','AWS CloudFormation\nProduction / trial stacks',920,1330,190,84)
node('trialapi','api','API Gateway\nTrial HTTP API',1180,1330,180,84)
node('s3','s3','Amazon S3\nTrial code artifact',1440,1330,180,84)
node('triallambda','lambda','AWS Lambda\nTrialHandler (fixtures)',1700,1330,180,84)
node('trialddb','ddb','Amazon DynamoDB\nTrialData',1960,1330,180,84)
node('trialiam','iam','AWS IAM\nTrial role',2220,1330,180,84)
node('triallogs','cw','Amazon CloudWatch\nTrial log groups',2480,1330,210,84)

edge('client','api','HTTPS / JSON',both=True,step=(555,415))
edge('api','lambda','Invoke',points=[(855,565),(1230,565)],anchors=(.5,1,.5,0),step=(1020,565))
edge('api','site-lambda','PWA assets (HTML / CSS / JS / OCR) + health',anchors=(1,.1,0,.3))
edge('api','speech-lambda','POST /v1/speech',points=[(1000,455),(1000,980)],anchors=(1,.5,0,.3))
edge('speech-lambda','ddb','Speech quotas',color='#7c3aed',points=[(1430,980),(1430,790)],anchors=(1,.3,0,.8),dashed=True)
edge('speech-lambda','secret','Read key | opt-in',color='#b62471',points=[(1390,1030),(1390,850),(2100,850),(2100,710)],anchors=(1,.6,1,.3),dashed=True)
edge('site-lambda','fnlogs','Logs',color='#b62471',points=[(1390,375),(2110,375),(2110,595),(2555,595)],anchors=(1,.3,.5,0),dashed=True)
edge('speech-lambda','google','Selected text | opt-in',color='#64748b',points=[(1060,1010),(1060,1220),(430,1220)],anchors=(0,.5,.5,0),both=True,dashed=True)
edge('lambda','ddb','Cache / quota / lock',color='#7c3aed',both=True,step=(1470,700))
edge('lambda','off','Cache miss | HTTPS',color='#c2610c',points=[(1400,700),(1400,190),(1620,190)],anchors=(1,.3,.5,1),both=True,step=(1430,190))
edge('iam','lambda','Execution role',color='#b62471',points=[(1940,610),(1390,610),(1390,705)],anchors=(.5,1,1,.3),dashed=True)
edge('api','apilogs','Access logs',color='#b62471',points=[(855,285),(2120,285),(2120,660)],anchors=(.5,0,0,.25),dashed=True)
edge('lambda','fnlogs','Function logs',color='#b62471',points=[(1420,820),(2400,820),(2400,660)],anchors=(1,.6,0,.25),dashed=True)
edge('iam','site-lambda','Site role',color='#b62471',anchors=(0,.1,1,.1),dashed=True)
edge('iam','speech-lambda','Speech role',color='#b62471',points=[(2090,525),(2090,870),(1370,870),(1370,950)],anchors=(1,.9,1,.1),dashed=True)
edge('speech-lambda','fnlogs','Speech logs',color='#b62471',points=[(1410,1060),(2680,1060),(2680,730)],anchors=(1,.8,1,.7),dashed=True)
edge('cw','apilogs',color='#b62471',anchors=(.25,1,.5,0),dashed=True)
edge('cw','fnlogs',color='#b62471',anchors=(.75,1,.5,0),dashed=True)
edge('ddb','cache',color='#7c3aed',points=[(1725,855),(1572,855)],anchors=(.5,1,.5,0),dashed=True)
edge('ddb','quota',color='#7c3aed',anchors=(.5,1,.5,0),dashed=True)
edge('ddb','lock',color='#7c3aed',points=[(1725,855),(1962,855)],anchors=(.5,1,.5,0),dashed=True)
edge('client','photo','Selected photo',color='#087f8c',anchors=(.25,1,.5,0))
edge('client','barcode','Camera / GTIN',color='#087f8c',anchors=(.75,1,.5,0))
edge('photo','barcode','Decode',color='#087f8c')
edge('photo','ocr','Text mode',color='#087f8c',anchors=(.5,1,.5,0),step=(160,890))
edge('ocr','speech','Reviewed text',color='#087f8c')
edge('client','speech','Read fields',color='#087f8c',points=[(550,530),(550,900),(430,900)],anchors=(.8,1,.5,0))
edge('barcode','api','Lookup GTIN',color='#087f8c',points=[(590,725),(590,455)],anchors=(1,.3,0,.5))
edge('speech','local','Optional /v1/speech',color='#64748b',points=[(430,1190),(162,1190)],anchors=(.5,1,.5,0),dashed=True)
edge('local','google','Selected text',color='#64748b',both=True,dashed=True)
edge('client','local',color='#64748b',points=[(15,414.5),(15,1379.5)],anchors=(0,.3,0,.3),both=True,dashed=True)
text('local-mode-label','Local mode',40,1200,150,30,14)
edge('local','off',color='#64748b',points=[(600,1379.5),(600,175),(1450,175),(1450,79.5)],anchors=(1,.3,0,.3),both=True,dashed=True)
text('local-off-label','Local OFF lookup',650,145,220,30,14)
edge('cdk','cfn','Deploy',color='#64748b',dashed=True)
edge('cfn','api','Provision',color='#64748b',points=[(1015,1200),(645,1200),(645,350),(855,350)],anchors=(.5,0,.5,0),dashed=True)
edge('cfn','triallambda','Trial stack',color='#64748b',points=[(1015,1230),(1790,1230)],anchors=(.5,0,.5,0),dashed=True)
edge('trialapi','triallambda','Invoke',points=[(1270,1295),(1790,1295)],anchors=(.5,0,.5,0))
edge('s3','triallambda','Code artifact',color='#6b8e23',dashed=True)
edge('triallambda','trialddb','Read / write',color='#7c3aed',both=True)
edge('trialiam','triallambda','Role',color='#b62471',points=[(2310,1530),(1790,1530)],anchors=(.5,1,.5,1),dashed=True)
edge('triallambda','triallogs','Logs',color='#b62471',points=[(1790,1555),(2585,1555)],anchors=(.5,1,.5,1),dashed=True)
text('pipeline','Handler: validate GTIN → daily quota → cache → lock → OFF budget → normalize → cache write → JSON',715,1120,1330,30,17)
text('guards','HTTP API: 10 req/s, burst 20 | 3 production Lambdas | OFF: 10/min, 25/day | Speech: 5/min, 100/day',715,1170,1660,30,17)
text('browser-note','Installable PWA. Shell and OCR assets cache on device after use; photos and product responses do not. Google voice is optional.',40,1608,2700,32,17)
text('inventory-title','AWS service inventory: 7 core services + optional Secrets Manager | 3 production functions + 1 trial function',40,1660,2700,35,21,True)
for i,(icon,label) in enumerate([('api','Amazon API Gateway'),('lambda','AWS Lambda'),('ddb','Amazon DynamoDB'),('iam','AWS IAM'),('cw','Amazon CloudWatch'),('s3','Amazon S3'),('cfn','AWS CloudFormation'),('secret','Secrets Manager (optional)')]):node('inventory-'+icon,icon,label,40+i*345,1720,330,64)
text('provenance','Official AWS Architecture Icons (July 2026). CDK is tooling, not an additional AWS service. Resources are code-defined; live deployment is not asserted.',40,1830,2700,30,15)

name='LabelVoice_Combined_Flows'
E.indent(mx);E.ElementTree(mx).write(OUT/(name+'.drawio'),encoding='utf-8',xml_declaration=True)
E.ElementTree(svg).write(OUT/(name+'.svg'),encoding='utf-8',xml_declaration=True)
allcells=list(root.iter('mxCell'));ids={c.get('id') for c in allcells};assert len(allcells)==len(ids)
for c in allcells:
 for attr in ['parent','source','target']:assert not c.get(attr) or c.get(attr) in ids
for c in allcells:
 value=html.unescape(re.sub('<[^>]+>',' ',c.get('value','')))
 assert not re.search('[\u00c0-\u1ef9]',value.replace('→','')),value
print('Single page;',len(nodes),'icon nodes;',edgecount,'connections; 7 core AWS services + optional Secrets Manager.')
