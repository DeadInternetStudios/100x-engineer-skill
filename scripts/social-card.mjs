// Draws the card GitHub shows when the repo link is unfurled on X, Slack, Discord or a chat, and the one GitHub search shows
// beside the result. One picture, 1280 by 640, the size GitHub asks for its social preview:
//
//   surface  the social preview, uploaded once in Settings, and kept here so it can be drawn again
//   rules    three things only. The mask, the wordmark, and the line that says what the tool promises
//   color    the card is a night sky, not a splash screen: near-black with a cold glow behind the mask
//   type     the wordmark is sans and large, the line is sans in capitals, wide, with no full stop
//
// The mask is the brand mark in docs/img/brand/mask.png, inlined as a data URL so the page needs no file requests.
// The picture is drawn at twice the size and reduced to 1280 by 640, which keeps the pixel edges of the mask sharp
// and keeps the file under the 1 MB GitHub allows. A person still has to upload it: GitHub has no API for this image.
//
//   node scripts/social-card.mjs              writes docs/img/brand/social-preview.png
//   node scripts/social-card.mjs --out a.png  writes somewhere else
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywright } from '../lib/playwright.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MASK = path.join(ROOT, 'docs', 'img', 'brand', 'mask.png');

// The three things on the card. The test pins them, so the picture and the words cannot drift apart.
export const CARD = {
  width: 1280,
  height: 640,
  out: path.join(ROOT, 'docs', 'img', 'brand', 'social-preview.png'),
  wordmark: '100\u00d7',
  label: 'ENGINEER SKILL',
  line: 'VERIFIED BY CONSTRUCTION',
};

const C = { sky: '#04070e', ink: '#f2f9ff', glow: 'rgba(60,150,220,.32)', label: '#8ccfee', line: '#e6eef7' };
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

// Film grain, so the wide dark field does not band on a cheap screen. It sits under the type.
const GRAIN = '<svg class=grain width=1280 height=640><filter id=n><feTurbulence type=fractalNoise baseFrequency=0.85 numOctaves=3 stitchTiles=stitch/><feColorMatrix type=saturate values=0/></filter><rect width=1280 height=640 filter=url(#n)/></svg>';

export const page = (mask) => ['<!doctype html><meta charset=utf-8><style>',
  '*{margin:0;box-sizing:border-box}',
  'html,body{background:' + C.sky + '}',
  '#card{width:' + CARD.width + 'px;height:' + CARD.height + 'px;position:relative;overflow:hidden;background:' + C.sky + '}',
  '.glow{position:absolute;left:50%;top:190px;width:1200px;height:780px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,' + C.glow + ',rgba(20,60,120,.14) 55%,transparent 78%)}',
  '.hero{position:absolute;left:50%;top:46px;width:300px;height:300px;transform:translateX(-50%);z-index:2}',
  '.hero img{width:100%;height:100%;image-rendering:pixelated;filter:grayscale(1) brightness(1.06)}',
  '.tint{position:absolute;inset:0;background:linear-gradient(200deg,rgba(150,220,255,.9),rgba(40,110,200,.5) 55%,rgba(10,20,60,.6));mix-blend-mode:screen;-webkit-mask-image:url(' + mask + ');mask-image:url(' + mask + ');-webkit-mask-size:100% 100%;mask-size:100% 100%;opacity:.7}',
  '.num,.tag,.line{position:absolute;left:0;right:0;text-align:center;z-index:5}',
  '.num{top:376px;font:900 112px/1 ' + SANS + ';letter-spacing:-.045em;color:' + C.ink + '}',
  '.tag{top:500px;font:700 14px/1 ' + MONO + ';letter-spacing:.54em;color:' + C.label + ';text-indent:.54em}',
  '.line{top:530px;font:600 34px/1.2 ' + SANS + ';letter-spacing:.10em;color:' + C.line + ';text-indent:.10em}',
  '.grain{position:absolute;inset:0;opacity:.055;z-index:4}',
  '</style><div id=card><div class=glow></div>',
  '<div class=hero><img src=' + mask + '><div class=tint></div></div>',
  '<div class=num>' + CARD.wordmark + '</div><div class=tag>' + CARD.label + '</div><div class=line>' + CARD.line + '</div>',
  GRAIN,
  '</div>'].join('');

// Draw at twice the size, then reduce, so the mask's pixel edges land on exact halves instead of blurring.
export async function draw(out = CARD.out) {
  const mask = 'data:image/png;base64,' + fs.readFileSync(MASK).toString('base64');
  const { playwright } = resolvePlaywright(process.cwd());
  const browser = await playwright.chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: CARD.width, height: CARD.height }, deviceScaleFactor: 2 });
    await tab.setContent(page(mask));
    await tab.evaluate(() => globalThis.document.fonts.ready);
    const big = await tab.locator('#card').screenshot({ type: 'png' });
    const png = await tab.evaluate(async (src) => {
      const img = new globalThis.Image();
      img.src = src;
      await img.decode();
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    }, 'data:image/png;base64,' + big.toString('base64'));
    fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'));
    return out;
  } finally {
    await browser.close();
  }
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const at = process.argv.indexOf('--out');
  const out = at > 0 ? path.resolve(process.argv[at + 1]) : CARD.out;
  const file = await draw(out);
  const { size } = fs.statSync(file);
  console.log('wrote ' + path.relative(ROOT, file) + ', ' + CARD.width + ' by ' + CARD.height + ', ' + Math.round(size / 1024) + ' KB');
  if (size > 1000000) throw new Error('GitHub takes a social preview up to 1 MB; this one is ' + size + ' bytes');
}