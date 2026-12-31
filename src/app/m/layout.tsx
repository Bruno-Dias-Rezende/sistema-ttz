// Se o programa do app não carregar (login vencido, sinal ruim, cópia velha), a tela ficaria presa em "Abrindo…".
// Este trecho vai dentro da página, sem depender dos outros arquivos: depois de 8 segundos mostra um botão para abrir de novo.
// O botão troca a cópia guardada do app, mas nunca mexe nos abastecimentos que esperam envio (ficam no IndexedDB).
const SOCORRO = `(function(){
function aberto(){return !!window.__appAbriu}
async function deNovo(b,t){
  b.disabled=true;b.textContent='Abrindo de novo…';
  try{await fetch('/sw.js?t='+Date.now(),{cache:'no-store',mode:'no-cors'})}
  catch(e){b.disabled=false;b.textContent='Abrir de novo';t.textContent='Sem internet agora. Procure um lugar com sinal e toque no botão.';return}
  try{var r=await navigator.serviceWorker.getRegistrations();for(var i=0;i<r.length;i++)await r[i].unregister()}catch(e){}
  try{var k=await caches.keys();for(var j=0;j<k.length;j++)await caches.delete(k[j])}catch(e){}
  location.replace(location.pathname+'?t='+Date.now());
}
setTimeout(function(){
  if(aberto())return;
  var d=document.createElement('div');d.id='socorro';d.setAttribute('role','alert');
  d.style.cssText='position:fixed;left:16px;right:16px;bottom:24px;z-index:99;background:#fff;border:2px solid #b86e00;border-radius:14px;padding:18px;font:16px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.2)';
  var h=document.createElement('b');h.textContent='O app não terminou de abrir';h.style.fontSize='18px';
  var t=document.createElement('p');t.style.margin='6px 0 14px';t.textContent=navigator.onLine?'Toque no botão para abrir de novo. Os abastecimentos guardados no celular não são apagados.':'Sem internet agora. Procure um lugar com sinal e toque no botão.';
  var b=document.createElement('button');b.textContent='Abrir de novo';b.style.cssText='width:100%;min-height:52px;border:0;border-radius:10px;background:#274c87;color:#fff;font:700 17px system-ui,sans-serif';
  b.onclick=function(){deNovo(b,t)};
  d.appendChild(h);d.appendChild(t);d.appendChild(b);document.body.appendChild(d);
  var v=setInterval(function(){if(aberto()){clearInterval(v);d.remove()}},500);
},8000);
})();`;

export default function LayoutMotorista({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SOCORRO }} />
      {children}
    </>
  );
}
