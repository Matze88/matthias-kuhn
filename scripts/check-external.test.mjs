import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addExternalLink, checkTarget, collectLinks} from './check-external.mjs';

test('same-site links skipped; external fragments grouped with all source pages',()=>{
  const links=new Map();
  addExternalLink(links,'https://matthias-kuhn.at/journal/','/');
  addExternalLink(links,'http://www.matthias-kuhn.at/','/');
  addExternalLink(links,'https://example.org/a?x=1&y=2#one','/a/');
  addExternalLink(links,'https://example.org/a?x=1&y=2#two','/b/');
  addExternalLink(links,'mailto:test@example.org','/');
  assert.deepEqual([...links], [['https://example.org/a?x=1&y=2',new Set(['/a/','/b/'])]]);
});
const response=status=>({status,detail:'HTTP '+status});
const classify=async(...responses)=>checkTarget('https://example.org/',async()=>responses.shift(),async()=>{});
test('successful links, retry recovery and robot blocking',async()=>{
  assert.equal((await classify(response(200))).level,'ok');
  assert.equal((await classify(response(503),response(200))).level,'ok');
  for(const status of [401,403,429]) assert.equal((await classify(response(status))).level,'warning');
});
test('only consistent missing responses fail the weekly check',async()=>{
  assert.equal((await classify(response(404),response(404))).level,'error');
  assert.equal((await classify(response(410),response(410))).level,'error');
  assert.equal((await classify({detail:'ENOTFOUND'},{detail:'ENOTFOUND'})).level,'error');
  assert.equal((await classify(response(404),response(503))).level,'warning');
  assert.equal((await classify(response(503),response(503))).level,'warning');
  assert.equal((await classify({detail:'Zeitüberschreitung'},{detail:'Zeitüberschreitung'})).level,'warning');
});

test('HTML extraction decodes entities and records every source page',()=>{
  const dist=mkdtempSync(join(tmpdir(),'check-links-'));
  try {
    mkdirSync(join(dist,'journal'));
    writeFileSync(join(dist,'index.html'),'<a href="https://example.org/a?x=1&amp;y=2">Test</a>');
    writeFileSync(join(dist,'journal','index.html'),'<a href="https://example.org/a?x=1&amp;y=2#other">Test</a>');
    assert.deepEqual([...collectLinks(dist)],[['https://example.org/a?x=1&y=2',new Set(['/','/journal/'])]]);
  } finally {rmSync(dist,{recursive:true,force:true});}
});
