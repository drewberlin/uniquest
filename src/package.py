# Builds the standalone iPad web app into dist/ from driftwood.html and index.html
import os, shutil
os.makedirs('dist', exist_ok=True)
head_add='''<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="UniQuest">
<meta name="theme-color" content="#c7e8ff">
'''
sw_reg='''<script>if('serviceWorker' in navigator&&location.protocol.startsWith('http')){addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))}</script>
</body>'''
for src,dst in (('driftwood.html','index.html'),('index.html','prototype.html')):
    h=open(src).read()
    h=h.replace('<title>',head_add+'<title>',1)
    h=h.replace('maximum-scale=1, user-scalable=no">','maximum-scale=1, user-scalable=no, viewport-fit=cover">',1)
    i=h.rfind('</body>'); h=h[:i]+sw_reg+h[i+7:]
    open('dist/'+dst,'w').write(h)
print('dist updated')
