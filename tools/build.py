"""Regenerates ../index.html from items.json + ld.json. Run: python3 tools/build.py"""
import json,re,html,os,sys
SP=os.path.dirname(os.path.abspath(__file__)); root=os.path.dirname(SP)
items=json.load(open(SP+'/items.json')); ld=open(SP+'/ld.json').read().split('\n=====\n')
e=html.escape
AD=str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789')
def dur(d):
    s=d.split('·')[0].strip().translate(AD)
    m=re.match(r'(\d+):(\d+)',s)
    if m: return '%d:%02d'%(int(m.group(1)),int(m.group(2)))
    mins=0;secs=0
    if 'دقيقتان' in s: mins=2
    elif re.search(r'(\d+)\s*دقائق',s): mins=int(re.search(r'(\d+)\s*دقائق',s).group(1))
    elif 'دقيقة' in s: mins=1
    m=re.search(r'(\d+)\s*(ثانية|ثوانٍ|ثوان)',s)
    if m: secs=int(m.group(1))
    t=mins*60+secs
    return '%d:%02d'%(t//60,t%60)
STAR='<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l2.9 7.2 7.6.5-5.9 4.9 1.9 7.4L12 17.4l-6.5 4.1 1.9-7.4L1.5 9.2l7.6-.5z"/></svg>'
PLAY='<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>'
STOP='<svg class="i-stop" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6z"/></svg>'
SPK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3zM16 8.2a5 5 0 010 7.6l-1.3-1.5a3 3 0 000-4.6zM18.6 5.3a9 9 0 010 13.4l-1.3-1.5a7 7 0 000-10.4z"/></svg>'
def row(i):
    d=dur(i['date']); date=i['date'].split('·',1)[1].strip() if '·' in i['date'] else ''
    if i['type']=='video':
        attrs='data-href="%s"'%e(i['href']); thumb='<img src="%s" alt="" loading="lazy" width="58" height="72">'%i['thumb']; tag=''; aid='act-%02d'%i['n']
    else:
        attrs='data-audio="%s"'%e(i['src']); thumb=SPK; tag='Audio · '; aid='act-'+re.sub(r'[^a-z0-9]+','-',os.path.splitext(os.path.basename(i['src']))[0].lower())
    ar = '' if i['ar'].strip()==i['en'].strip() else e(i['ar'])
    return f'''<li class="act" id="{aid}" data-lang="{i['lang']}" data-kind="{i['kind']}" {attrs}>
<button type="button" class="act-row" aria-expanded="false">
<span class="act-thumb">{thumb}</span>
<span class="act-main"><span class="vh">Play</span> <span class="act-en">{e(i['en'])}</span><span class="act-desc">{tag}{e(i['desc'])}</span></span>
<span class="act-ar" lang="ar" dir="rtl">{ar}</span>
<span class="act-when"><b>{d}</b><span lang="ar" dir="rtl">{e(date)}</span></span>
<span class="act-go" aria-hidden="true">{PLAY}{STOP}</span>
</button>
</li>'''
groups=[('ar','commercial','Arabic Commercials','إعلانات عربية','bill-ar'),('ar','narration','Arabic Narration &amp; Explainers','سرد وشروح','bill-ar-n'),('en','commercial','English Commercials','إعلانات إنجليزية','bill-en'),('en','narration','English Narration &amp; Explainers','سرد وشروح','bill-en-n')]
bill=''
for lang,kind,t,ta,gid in groups:
    rows='\n'.join(row(i) for i in items if i['lang']==lang and i['kind']==kind)
    bill+=f'''<section class="bill-group" id="{gid}" aria-labelledby="{gid}-h">
<div class="group-head"><h3 id="{gid}-h">{t}</h3><span lang="ar" dir="rtl">{ta}</span></div>
<ul class="bill-list">
{rows}
</ul>
</section>
'''
clients=[('Fawry','fawry.png'),('Bosta','bosta.png'),('Mars','mars.png'),('Schneider Electric','se.png'),('MetLife','metlife.png'),('Odoo','odoo.png'),('HANIMEX','hanimex.png'),('Waffarha','wafferha.png'),('Ariston','ariston.png'),('Farm Frites','farmfrites.png'),('PSchola','pschola.png'),('Haty Ahmed Nada','hayati.png'),('ariika','arica.png'),('AROMA','aroma.png'),('Sawa Parking','sawaparking.png'),('Pfizer','pfizer.png'),('Future University in Egypt','fue.png'),('Moko','moko.png'),('Chery','chery.png')]
BIGLOGO={'Fawry':'logos/c-fawry.png','Bosta':'logos/c-bosta.png','Mars':'logos/c-mars.png','MetLife':'logos/c-metlife.png','Ariston':'logos/c-ariston.png','Farm Frites':'logos/c-farmfrites.png','ariika':'logos/c-ariika.png','Pfizer':'logos/c-pfizer.png','Future University in Egypt':'logos/c-fue.png','Moko':'logos/c-moko.png','HANIMEX':'logos/c-hanimex2.png','Chery':'logos/c-chery.png','Schneider Electric':'logos/c-schneider.png','Waffarha':'logos/c-waffarha.png','Odoo':'logos/c-odoo.png','Sawa Parking':'logos/c-sawaparking.png','AROMA':'logos/c-aroma.png','Haty Ahmed Nada':'logos/c-haty.jpg'}
cl='\n'.join(('<li class="a%d"><img class="client-logo" src="%s" alt="%s" loading="lazy"></li>'%((k%4)+1,BIGLOGO[n],e(n)) if n in BIGLOGO else '<li class="a%d">%s</li>'%((k%4)+1,e(n))) for k,(n,f) in enumerate(clients))
foot_acts=''.join(f'<span>{n}{STAR if k<5 else ""}</span>' for k,n in enumerate(['Fawry','Bosta','Mars','Schneider Electric','MetLife','Odoo']))
ldtags='\n'.join('<script type="application/ld+json">%s</script>'%x.strip() for x in ld if x.strip())
page=f'''<!doctype html>
<html lang="en">
<head>
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-LZ5T4M88YC"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag("js",new Date());gtag("config","G-LZ5T4M88YC");</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Khaled Zaki (خالد زكي) | Zak Voice — Voice Over, Audio Production &amp; Sound Engineering</title>
<meta name="description" content="Khaled Zaki (خالد زكي), known as Zak: Zak Voice, Egyptian voice over artist, audio production and sound engineering in Arabic and English, 8+ years. خالد زكي (زاك فويس): تعليق صوتي، إنتاج صوتي، هندسة صوتية لإعلانات وتنويهات وفيديوهات تعريفية.">
<meta name="google-site-verification" content="RCohIz3Qs6N8Vb9ovESL4dVozqrJ73utgqimEw5GLwE">
<meta name="theme-color" content="#e9e1cf">
<link rel="canonical" href="https://zakvoice.com/">
<meta property="og:type" content="website">
<meta property="og:title" content="Zak Voice | Khaled Zaki (خالد زكي) — Voice Over, Audio Production, Sound Engineering">
<meta property="og:description" content="Zak Voice: Arabic and English voice over, audio production and sound engineering by Khaled Zaki (Zak). تعليق صوتي، إنتاج صوتي، هندسة صوتية — خالد زكي (زاك فويس).">
<meta property="og:url" content="https://zakvoice.com/">
<meta property="og:site_name" content="Zak Studio">
<meta property="og:image" content="https://zakvoice.com/share-card.jpg">
<meta property="og:image:secure_url" content="https://zakvoice.com/share-card.jpg">
<meta property="og:image:width" content="844">
<meta property="og:image:height" content="781">
<meta property="og:image:alt" content="Khaled Zaki (Zak), Zak Voice">
<meta property="og:image:type" content="image/jpeg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Zak Voice | Khaled Zaki (خالد زكي) — Voice Over, Audio Production, Sound Engineering">
<meta name="twitter:description" content="Zak Voice: Arabic and English voice over, audio production and sound engineering by Khaled Zaki (Zak). تعليق صوتي، إنتاج صوتي، هندسة صوتية — خالد زكي (زاك فويس).">
<meta name="twitter:image" content="https://zakvoice.com/share-card.jpg">
<link rel="icon" href="logo.png">
<link rel="preload" href="assets/fonts/league-gothic-400-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/alfa-slab-one-400-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="styles.css">
{ldtags}
</head>
<body>
<a class="vh" href="#bill">Skip to the work</a>

<header class="mast">
<div class="sheet mast-in">
<a class="mast-brand" href="#top" aria-label="Zak Studio, top of page"><img src="logo-mark.png" alt="" width="31" height="46"><span>Zak Studio</span></a>
<nav class="mast-links" aria-label="Sections">
<a href="#headliner">Demo</a>{STAR}
<a href="#bill" data-jump="ar">Arabic</a>{STAR}
<a href="#bill" data-jump="en">English</a>{STAR}
<a href="#clients">Clients</a>
</nav>
<a class="btn" href="#book">Book a session</a>
</div>
</header>

<main id="top">
<section class="sheet bill-head" aria-label="Zak Studio">
<h1 class="vh">Zak Voice — Khaled Zaki (Zak), Arabic and English voice over artist, audio production and sound engineering. تعليق صوتي، إنتاج صوتي، هندسة صوتية</h1>
<span class="fit band-name pass" data-fit aria-hidden="true">Zak Studio</span>
<span class="fit band-voice pass pass-blue" data-fit aria-hidden="true">Arabic &amp; English Voice</span>
<p class="band-ar pass pass-black" lang="ar" dir="rtl">{STAR}<span>خالد زكي — معلق صوتي ومهندس صوت</span>{STAR}</p>
<p class="band-tonight pass pass-black"><span>Tonight: <b>the official demo</b></span></p>
<div class="band-act on-ink pass pass-black">
<a href="#headliner" data-play-demo>{PLAY.replace(' class="i-play"','')}<span>Play the demo</span></a>
{STAR}
<a class="go-book" href="#book">Book a session</a>
</div>
<p class="band-acts pass pass-black" aria-label="Voiced for">{foot_acts}</p>
</section>

<section class="sheet sec" id="headliner" aria-labelledby="headliner-h">
<h2 class="sec-head" id="headliner-h">Zak&rsquo;s Demo</h2>
<div class="headliner">
<div class="headliner-copy">
<p class="lede">The voice <em>and</em> the engineer, on one bill.</p>
<p class="bio">Khaled Zaki (Zak) is an engineer and voice-over artist with 8+ years of experience. Commercials, documentary narration, character voices and sound design in Arabic and English, recorded and mixed to professional standards.</p>
<p class="bio-ar" lang="ar" dir="rtl">معلق صوتي ومهندس صوت مصري: إعلانات وتنويهات وفيديوهات تعريفية بالعربية والإنجليزية.</p>
<p class="bio"><strong>Faster, simpler and less of a headache.</strong></p>
</div>
<div class="headliner-media">
<div class="plate"><video id="demo-video" controls preload="none" playsinline poster="demo-video-poster.jpg" src="demo-video.mp4" aria-label="Zak Studio official demo"></video></div>
<div class="plate-cap"><strong>Official demo</strong>
<div class="seg" role="group" aria-label="Demo language"><button type="button" data-demo="en" aria-pressed="true">English</button><button type="button" data-demo="ar" aria-pressed="false" lang="ar">عربي</button></div>
</div>
</div>
</div>
</section>

<section class="sheet sec" id="clients" aria-labelledby="clients-h">
<h2 class="sec-head blue ornate" id="clients-h">Also appearing for</h2>
<ul class="acts">
{cl}
</ul>
</section>

<section class="sheet sec" id="bill" aria-labelledby="bill-h">
<h2 class="sec-head red" id="bill-h">On the bill</h2>
<div class="bill-tools">
<div class="seg" role="group" aria-label="Language"><button type="button" data-filter="lang" data-value="all" aria-pressed="true">All</button><button type="button" data-filter="lang" data-value="ar" aria-pressed="false">Arabic</button><button type="button" data-filter="lang" data-value="en" aria-pressed="false">English</button></div>
<div class="seg" role="group" aria-label="Kind of work"><button type="button" data-filter="kind" data-value="all" aria-pressed="true">All</button><button type="button" data-filter="kind" data-value="commercial" aria-pressed="false">Ads</button><button type="button" data-filter="kind" data-value="narration" aria-pressed="false">Narration</button></div>
<p class="bill-count" id="bill-count" aria-live="polite">{len(items)} acts on the bill</p>
</div>
{bill}
<p class="bill-empty" id="bill-empty" hidden>Nothing on the bill matches. Clear a filter to see every act.</p>
</section>

<section class="book on-red" id="book" aria-labelledby="book-h">
<div class="sheet">
<h2 class="fit" id="book-h" data-fit>Book a session</h2>
<p class="book-sub">{STAR}<span>Arabic. English. Recorded and mixed.</span>{STAR}</p>
<form class="coupon" id="book-form" novalidate>
<h3>Send the brief</h3>
<p>Fill in what you know. It opens WhatsApp with your brief written out, ready to send to Zak.</p>
<div class="fields">
<div class="field"><label for="f-name">Your name</label><input id="f-name" name="name" type="text" autocomplete="name" required></div>
<div class="field"><label for="f-company">Company or agency</label><input id="f-company" name="company" type="text" autocomplete="organization"></div>
<fieldset class="field"><legend>Language</legend><div class="choices">
<label><input type="radio" name="language" value="Arabic"><span>Arabic</span></label>
<label><input type="radio" name="language" value="English"><span>English</span></label>
<label><input type="radio" name="language" value="Arabic and English"><span>Both</span></label>
</div></fieldset>
<fieldset class="field"><legend>Kind of work</legend><div class="choices">
<label><input type="radio" name="kind" value="Commercial"><span>Commercial</span></label>
<label><input type="radio" name="kind" value="Narration"><span>Narration</span></label>
<label><input type="radio" name="kind" value="Explainer"><span>Explainer</span></label>
<label><input type="radio" name="kind" value="Natural speaking"><span>Natural speaking</span></label>
<label><input type="radio" name="kind" value="Other"><span>Other</span></label>
</div></fieldset>
<div class="field"><label for="f-length">Script length</label><input id="f-length" name="length" type="text" placeholder="30 seconds, or 120 words"></div>
<div class="field"><label for="f-deadline">Deadline</label><input id="f-deadline" name="deadline" type="date"></div>
<div class="field full"><label for="f-notes">Anything else</label><textarea id="f-notes" name="notes" placeholder="Tone, dialect, where it will run"></textarea></div>
</div>
<div class="coupon-actions">
<button class="btn" type="submit">Send on WhatsApp</button>
<button class="btn line" type="button" id="book-email" hidden>Send by email</button>
<a class="btn line" href="https://api.whatsapp.com/send?phone=201016081474" target="_blank" rel="noreferrer">Just chat on WhatsApp</a>
</div>
<p class="coupon-note">Nothing is stored on this site. The brief goes straight into your own WhatsApp.</p>
</form>
</div>
</section>
</main>

<footer class="foot on-ink">
<div class="sheet foot-in">
<img src="logo.png" alt="Zak Studio" width="115" height="64">
<p>Video acts play from Instagram or Facebook. Audio acts play right here. Zak Studio, Egypt.</p>
<div class="foot-links">
<a class="btn on-dark line" href="https://www.instagram.com/zak_voice/" target="_blank" rel="noreferrer">Instagram @zak_voice</a>
<a class="btn on-dark" href="https://api.whatsapp.com/send?phone=201016081474" target="_blank" rel="noreferrer">WhatsApp</a>
</div>
</div>
</footer>
<script src="app.js" defer></script>
</body>
</html>
'''
open(root+'/index.html','w').write(page)
print(len(page), [dur(i['date']) for i in items])
