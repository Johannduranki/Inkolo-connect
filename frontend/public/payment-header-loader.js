// Both the static member checkout and Angular dashboard use the current dashboard bundle.
if(location.pathname.replace(/\/$/,'')==='/payments/cycle'){
  const original=document.querySelector('body > header');
  const mount=document.createElement('duranki-payment-header');
  const params=new URLSearchParams(location.search);
  const back=original?.querySelector('a[href="/dashboard/member"]');
  if(back && params.get('communityId'))back.href='/dashboard/member?communityId='+encodeURIComponent(params.get('communityId'));
  async function start(){
    // Request the directory entry directly: some TLS proxies return an HTTP redirect for /login.
    const response=await fetch('/login/',{cache:'no-cache',redirect:'error'});
    if(!response.ok)return;
    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
    const path=[...doc.querySelectorAll('script[type=module][src]')].map(s=>s.getAttribute('src')).find(src=>/^\/?main(?:[-.][\w-]+)?\.js$/.test(src));
    if(!path||!original)return;
    original.before(mount);
    await import('/'+path.replace(/^\//,''));
  }
  start().catch(()=>{}); // The static dashboard return link remains usable when the bundle is unavailable.
}
