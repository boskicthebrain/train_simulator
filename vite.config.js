import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Puts script and styles into index.html, so that the game also starts from the file without a server.
const oneFile = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle);
    const html = files.find((f) => f.fileName === 'index.html');
    const css = files.find((f) => f.fileName.endsWith('.css'));
    const js = files.find((f) => f.type === 'chunk');
    const notice = `Three.js\n\n${readFileSync('node_modules/three/LICENSE', 'utf8')}`;
    html.source = html.source
      .replace('<head>', () => `<head>\n    <!--\n${notice}\n    -->`)
      .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css.source}</style>`)
      .replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${js.code.replaceAll('</script', '<\\/script')}</script>`);
    for (const f of [css, js]) delete bundle[f.fileName];
  },
};

export default defineConfig({ plugins: [oneFile] });
