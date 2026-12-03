import subprocess, sys
targets={'index.html':'./world-proto.js','driftwood.html':'./world-driftwood.js'}
import os
for out,world in targets.items():
    if not os.path.exists(world): continue
    subprocess.run(['npx','esbuild','core.js','--bundle','--minify','--format=iife','--target=es2020',f'--alias:world={world}','--outfile=bundle.js','--log-level=warning'],check=True)
    b=open('bundle.js').read().replace('</script','<\\/script')
    t=open('template.html').read()
    open(out,'w').write(t.replace('/*BUNDLE*/',b))
    print(out,len(b)//1024,'KB')
