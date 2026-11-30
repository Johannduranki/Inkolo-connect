import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import helmet from 'helmet';
import { identityOcrSecurity, identityOcrDocumentSecurity } from '../src/identity-ocr-security.js';

test('OCR policy permits same-origin workers and WASM only on OCR entry routes', async () => {
  const app=express();app.use(helmet());app.use(identityOcrSecurity);app.use((_req,res)=>res.send('ok'));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  try {
    for(const path of ['/', '/login', '/login/', '/login/index.html', '/tesseract/worker.min.js']) {
      const res=await fetch(`http://127.0.0.1:${server.address().port}${path}`),policy=res.headers.get('content-security-policy');
      assert.match(policy,/script-src 'self' 'wasm-unsafe-eval'/);
      assert.match(policy,/worker-src 'self'/);assert.match(policy,/img-src 'self' data: blob:/);
      assert.ok(!policy.includes("'unsafe-eval'"));assert.ok(!policy.includes('worker-src *'));
    }
    for(const path of ['/api/auth/login','/dashboard/member','/other']) {
      const res=await fetch(`http://127.0.0.1:${server.address().port}${path}`);
      assert.ok(!res.headers.get('content-security-policy').includes('wasm-unsafe-eval'));
    }
  } finally { server.closeAllConnections();await new Promise(resolve=>server.close(resolve)); }
});

test('Angular shell policy supports registration after client-side dashboard navigation',async()=>{
  const app=express();app.use(helmet());app.use(identityOcrDocumentSecurity);app.use((_req,res)=>res.send('shell'));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  try{
    const response=await fetch(`http://127.0.0.1:${server.address().port}/dashboard/member`);
    assert.match(response.headers.get('content-security-policy'),/img-src 'self' data: blob:/);
    assert.match(response.headers.get('content-security-policy'),/worker-src 'self'/);
    assert.match(response.headers.get('content-security-policy'),/'wasm-unsafe-eval'/);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
