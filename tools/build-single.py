"""Bundle the game into one self-contained HTML body for hosting as a single page.

Usage: python3 tools/build-single.py OUT.html
The output has no <html>/<head>/<body> wrapper: the host adds that skeleton.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPTS = ['data', 'sim', 'events', 'audio', 'map', 'ui']

html = (ROOT / 'index.html').read_text()
body = html.split('<body>', 1)[1].split('</body>', 1)[0]
body = re.sub(r'\s*<script src="js/[a-z]+\.js"></script>', '', body)
fonts = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com[^"]+)"', html).group(1)
css = (ROOT / 'css/style.css').read_text()
js = '\n'.join((ROOT / f'js/{n}.js').read_text() for n in SCRIPTS)

out = f'''<title>Frostline</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{fonts}">
<style>
{css}
</style>
{body.strip()}
<script>
{js}
</script>
'''
pathlib.Path(sys.argv[1]).write_text(out)
print(f'wrote {sys.argv[1]} ({len(out):,} bytes)')
