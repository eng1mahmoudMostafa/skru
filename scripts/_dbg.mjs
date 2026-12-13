import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 430, height: 932 });
p.on('pageerror', e => console.log('[pageerror]', e.message));
p.on('console', m => { if (m.type() === 'error') console.log('[console error]', m.text().slice(0,200)); });
const dump = async (label) => {
  const s = await p.evaluate(() => ({
    url: location.href,
    value: document.querySelector('#nickname')?.value ?? null,
    buttons: [...document.querySelectorAll('button')].map(el => `${(el.textContent||'').trim().slice(0,18)}:${el.disabled}`),
    text: document.body.innerText.slice(0, 160).replace(/\n/g, ' | '),
  }));
  console.log(label, JSON.stringify(s, null, 1));
};
await p.goto('http://localhost:3000/create', { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 700));
await dump('visit1');
await p.$eval('#nickname', (el, v) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, 'محمود');
await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => [...document.querySelectorAll('button')].find(b => (b.textContent||'').trim()==='التالي')?.click());
await new Promise(r => setTimeout(r, 400));
await dump('after-next1');
// now go back to /create fresh, like the teams flow does
await p.goto('http://localhost:3000/create', { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 700));
await dump('visit2');
await b.close();
