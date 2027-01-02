import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';

// A page that starts in its loading state and never runs its fetch shows a spinner forever.
test('pages gated by useInitialPageLoading run an effect', () => {
  const pages=readdirSync('app',{recursive:true}).map(String).filter(f=>f.endsWith('page.tsx'));
  const stuck=pages.filter(f=>{
    const code=readFileSync('app/'+f,'utf8').replace(/^\s*\/\/.*$/gm,'');
    return /useInitialPageLoading\(/.test(code)&&!/\buseEffect\(|\buse[A-Z]\w*(Fetch|Query|Data|Load)\w*\(/.test(code.replace(/useInitialPageLoading\(/g,''));
  });
  assert.deepEqual(stuck,[]);
});
