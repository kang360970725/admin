// Keep Umi's hashed JS/CSS entry points, but resolve customer-facing metadata before JS runs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dist = process.argv[2] || 'dist';
const index = readFileSync(join(dist, 'index.html'), 'utf8');
if (!/<title>[^<]*<\/title>/.test(index)) throw new Error('Missing Umi document title');
const shell = index
  .replace(/<title>[^<]*<\/title>/, '<!--# include virtual="/_menu_meta/$menu_page" wait="yes" -->')
  .replace(/<link[^>]+rel="(?:icon|apple-touch-icon)"[^>]*>/g, '')
  .replace(
    /<meta name="viewport"[^>]*>/,
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
  )
  .replace('</head>', '<link rel="icon" type="image/png" href="/menu-assets/menu.png">\n</head>');
writeFileSync(join(dist, 'menu-shell.html'), shell);
