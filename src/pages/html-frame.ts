// HTML の版の、枠とのやり取り（決まり「描くと触る」「線と画面の位置」）。
// HTML は閉じた枠（sandbox）の中で動くので、外から中身の高さも、送った位置も分からない。
// そこで、HTML の終わりに短いスクリプトを足してから出す。足したスクリプトは、次の3つだけをする。
//   1. 開き終えた時に、中身の高さと、送った位置を、外へ知らせる
//   2. 中身を送った時に、送った位置を、外へ知らせる（線と印を、中身と一緒に動かすため）
//   3. 外から言われた位置まで、中身を送る（読み直して最初の状態に戻した時に、送った位置に戻すため）
// 中身の高さと送った位置には、画面いっぱいの入れ物（html や body は送られず、中の main や div が送られる作り）の分も入れる。
// あわせて、HTML の中のスクロールバーを隠す（スクロールバーが幅を取る端末と取らない端末で、折り返しの位置が変わらないように）。
// 枠の大きさは、選んだ幅の画面1つ分のまま変えない（100vh などで作った HTML の見た目を変えないため）。
// 部品の地図（決まり「気づきが付いてくる」）を測る時（送る前の、見えない枠）だけ、開き終えた時の知らせに、部品の地図も入れる。
// 版を出す枠では測らない（使わない上に、大きな HTML では重いため）。
// 別のファイルへ移ろうとした時（決まり「リンクで移る」）は、次のようにして、行き先だけを外へ知らせる（くわしくは link-move.ts）。
//   4. リンクを押した時と、行き先（action）のあるフォームの送るボタンを押した時は、移らせずに、行き先を外へ知らせる
//      （HTML が自分で止めた時は、何もしない。閉じた枠では、フォームは送られないので、ボタンを押した所で拾う）。
//      window.open も、開かせずに、行き先を知らせる。同じ画面の中へ飛ぶリンク（# で始まる物）は、HTML の中で飛ぶ。
//      閉じた枠の HTML（blob:）は、ブラウザが、# だけの移動もさせない（Not allowed to load local resource）ので、
//      URL の書き換え（history.replaceState）と、そこまで送ることと、hashchange の知らせを、こちらでする。
//      下の <base> があると history.pushState の # も別の場所になるので、枠の中の場所に直す
//   5. スクリプトが行き先を変えた時（location.href = … など）は、枠の中では止められない。そこで、相対の行き先が、
//      このサイトの /api/frame-move/ の下になるように、<base> を足す。移った先の小さなページが、行き先を外へ知らせる。
//      <base> を足すのは、利用者が画面を最初に触った時（触ったことも、外へ知らせる）。開いただけで自分で移る HTML は、
//      移れないままになるので、読み直しの繰り返しにならない（仕様書は「ボタンを押した後に、HTML が行き先を変えた時」）。
//      / で始まる行き先は、このサイトの画面（index.html）が開くので、そこから知らせる。
//      別のサイトへ移った時は知らせが来ないので、枠が読み直された時に、外から声をかけて（ping）、返事（pong）が無いことで分かる

import { FRAME_HASH_NAME, FRAME_MESSAGE, FRAME_MOVE_PATH, FRAME_SCREEN_NAME } from '../../shared/frame.ts'
import { isScreenPath } from '../../shared/github.ts'
import { type Layout, MAX_PARTS, MAX_PART_TEXT, checkLayout } from '../../shared/layout.ts'

export { FRAME_MESSAGE, FRAME_MOVE_PATH }

/** 枠の名前。移った先の画面（path）から開く時と、同じ画面の中の飛び先（hash。「#…」）がある時（決まり「移った先の画面」）。どちらも無い時は undefined */
export function frameName(screen: string | null | undefined, hash: string): string | undefined {
  const parts = [screen ? `${FRAME_SCREEN_NAME}${screen}` : '', hash ? `${FRAME_HASH_NAME}${hash}` : ''].filter(Boolean)
  return parts.length > 0 ? parts.join('\n') : undefined
}

/** 中身の高さと部品を測る直前に、枠の中で出す合図。Kotlin の版（src/kotlin/runtime/player.js）は、これで画面を下へのばす */
export const BEFORE_MEASURE = 'pre-11:before-measure'

/** 押して離す間に、これより大きく動いたら、押したと数えない（HTML の中の CSS の px。縮めて出すので、画面の上では、もっと小さい）。
 * 指とペンは、押し離しでぶれるので大きく取る（送る時は、ブラウザが pointercancel で知らせる） */
const PRESS_SLOP = 10
const PRESS_SLOP_TOUCH = 24

/** 中身の高さの上限（CSS の px）。とても長い HTML で、端末が重くならないように */
export const MAX_HTML_HEIGHT = 20000

// 部品の測量（決まり「気づきが付いてくる」）。開き終えた時（測る枠だけ）と、外から言われた時（決まり「部品の枠と透ける電球」。指した所の部品を、
// 置く前に見せるため。「気づきを追加」の後に1回）に、部品ごとに、種類・中の文字・四角（中身の左上からの CSS の px）を測る。
// 部品は、ボタン・リンク・入力・画像などと、文字を直に持つ要素。文字を持たない入れ物（div など）と、見えない要素（visibility: hidden など）は、部品にしない。
// 読むだけで、HTML の見た目も動きも変えない。数と文字の長さは、上限までで切る
const survey = `function survey(){let out=[],all=document.body?document.body.getElementsByTagName('*'):[],x0=scrollX,y0=scrollY;for(let i=0;i<all.length&&out.length<${MAX_PARTS};i++){const e=all[i],t=String(e.tagName).toLowerCase();if(e.ownerSVGElement||',script,style,noscript,template,'.indexOf(','+t+',')>=0)continue;let media=',a,button,input,select,textarea,img,svg,video,canvas,picture,iframe,'.indexOf(','+t+',')>=0,own='';for(let c=e.firstChild;c;c=c.nextSibling)if(c.nodeType===3)own+=c.nodeValue;let text=media?(t==='img'?e.getAttribute('alt'):(t==='input'||t==='textarea'||t==='select')?(e.value||e.getAttribute('placeholder')):e.textContent):own;text=String(text||'').replace(/\\s+/g,' ').trim().slice(0,${MAX_PART_TEXT});if(!media&&!text)continue;if(e.checkVisibility&&!e.checkVisibility({visibilityProperty:true}))continue;const r=e.getBoundingClientRect();if(!(r.width>0&&r.height>0))continue;out.push({tag:t,text:text,x:rd(r.left+x0),y:rd(r.top+y0+(box&&box!==e&&box.contains(e)?box.scrollTop:0)),w:rd(r.width),h:rd(r.height)})}return out}function rd(v){return Math.round(v*100)/100}`

/** 足す <base> の場所。「../」で上に上がっても、FRAME_MOVE_PATH の下に残るように、深くしておく */
export const FRAME_MOVE_BASE_PATH = `${FRAME_MOVE_PATH}${'_/'.repeat(8)}`

// 別のファイルへ移ろうとしたのを拾う（決まり「リンクで移る」）。枠の中の場所は blob: なので、このサイトの場所は、その中から読む。
// HTML が自分の <base> を持つ時は、足さない（その HTML の、ほかのファイルの読み方を変えないため）
const move = `function mv(u,raw){try{send({move:new URL(u,document.baseURI).href,raw:raw})}catch(x){}}function own(h){return location.href.split('#')[0]+h}let armed=false;function arm(){if(armed)return;armed=true;send({touched:true});try{if(!document.querySelector('base[href]')){const b=document.createElement('base');b.href=new URL(location.href).origin+'${FRAME_MOVE_BASE_PATH}';(document.head||document.documentElement).prepend(b)}}catch(x){}}['pointerdown','keydown','click'].forEach(function(t){addEventListener(t,arm,true)});function jump(h){const old=location.href;try{history.replaceState(history.state,'',own(h))}catch(x){}let id=h.slice(1);try{id=decodeURIComponent(id)}catch(x){}const t=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);if(t)t.scrollIntoView();else if(!id||id.toLowerCase()==='top')scrollTo(0,0);if(location.href!==old){dispatchEvent(new PopStateEvent('popstate',{state:history.state}));dispatchEvent(new HashChangeEvent('hashchange',{oldURL:old,newURL:location.href}))}}try{['pushState','replaceState'].forEach(function(n){const f=history[n];history[n]=function(s,t,u){if(typeof u==='string'&&u.charAt(0)==='#')u=own(u);return f.call(history,s,t,u)}})}catch(x){}try{const n=String(window.name),i=n.indexOf('${FRAME_HASH_NAME}');if(i===0||(i>0&&n.charAt(i-1)==='\\n'))jump(n.slice(i+${FRAME_HASH_NAME.length}))}catch(x){}addEventListener('click',function(e){if(e.defaultPrevented||e.button!==0||!e.target||!e.target.closest)return;const a=e.target.closest('a[href],area[href]');if(a){const raw=String(a.getAttribute('href'));if(/^\\s*javascript:/i.test(raw))return;e.preventDefault();if(/^\\s*#/.test(raw))jump(raw.trim());else mv(raw,raw);return}const s=e.target.closest('button,input[type=submit],input[type=image]'),f=s&&s.form;if(!f||(s.tagName==='BUTTON'&&s.type!=='submit'))return;const raw=String(s.getAttribute('formaction')||f.getAttribute('action')||'');if(!raw.trim()||/^\\s*(javascript:|#)/i.test(raw)||/^dialog$/i.test(s.getAttribute('formmethod')||f.getAttribute('method')||''))return;if(!f.noValidate&&!s.formNoValidate&&f.checkValidity&&!f.checkValidity())return;e.preventDefault();mv(raw,raw)});try{window.open=function(u){if(u!=null&&String(u).trim())mv(String(u),String(u));return null}}catch(x){}`

// 画面いっぱいの入れ物が送られる HTML でも、電球が付いてくるようにする（決まり「電球と画面の位置」）。
// 追いかける入れ物は、縦に送れて、見えていて、画面の全面（高さは全部、幅は 90% 以上）を覆う物だけ。
// 上の帯や下の帯が入れ物の外にある画面は、追いかけない（帯に置いた電球まで流れてしまうため）。
// html の overflow が visible の時の body は、body の指定が画面そのものの送りになるので、入れ物にしない。
// 入れ物が消えた・隠れた時は、送りの出来事が起きないので、時々見て、変わっていたら知らせる
const follow = `let box=null,last=0,timer=0;function shown(e){return !e.checkVisibility||e.checkVisibility({visibilityProperty:true,opacityProperty:true,checkVisibilityCSS:true,checkOpacity:true})}function wide(e){try{if(e===document.scrollingElement)return false;if(e===document.body){const h=getComputedStyle(document.documentElement);if(h.overflowY==='visible'&&h.overflowX==='visible')return false}if(e.scrollHeight-e.clientHeight<=1)return false;const o=getComputedStyle(e).overflowY;if(o!=='auto'&&o!=='scroll')return false;const r=e.getBoundingClientRect();return r.top<=1&&r.bottom>=innerHeight-1&&r.left<=innerWidth*0.1&&r.right>=innerWidth*0.9&&shown(e)}catch(x){return false}}function find(){const all=document.body?[document.body].concat(Array.prototype.slice.call(document.body.getElementsByTagName('*'))):[];let best=null,most=0;for(let i=0;i<all.length;i++){const e=all[i],over=e.scrollHeight-e.clientHeight;if(over>most&&wide(e)){best=e;most=over}}return best}function inner(){return box&&box.isConnected&&box.clientHeight>0&&shown(box)?box:null}function at(){const i=inner();return scrollY+(i?i.scrollTop:0)}function size(){const d=document.documentElement,b=document.body,i=inner();return Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0,i&&d?d.scrollHeight+i.scrollHeight-i.clientHeight:0)}function tell(){last=at();send({scroll:last})}function watch(){if(!timer)timer=setInterval(function(){if(at()!==last)tell()},300)}`

// 利用者が画面の中を押したのを知らせる（決まり「触った後」）。数えるのは、マウスのボタンか指を、ほとんど動かさずに押して離した時と、
// 欄にキーで書いた時と、キーでボタンを押した時（detail が 0 の click）。知らせるのは、枠が読み直されるまでに1回だけ。送るだけの時（ホイール、指で動かす、スクロールバー）は数えない。
// HTML のスクリプトが作った出来事（isTrusted でない物）も数えない
const press = `let down=null,said=false;function far(e){const s=down.mouse?${PRESS_SLOP}:${PRESS_SLOP_TOUCH};return Math.abs(e.clientX-down.x)>s||Math.abs(e.clientY-down.y)>s}function pressed(){if(said)return;said=true;send({pressed:true})}addEventListener('pointerdown',function(e){if(!e.isTrusted)return;const t=e.target,bar=t&&t.nodeType===1&&t!==document.documentElement&&t!==document.body&&t.clientWidth&&(e.offsetX>=t.clientWidth||e.offsetY>=t.clientHeight);down=e.isPrimary===false||e.button||bar?null:{id:e.pointerId,x:e.clientX,y:e.clientY,mouse:e.pointerType==='mouse'}},true);addEventListener('pointermove',function(e){if(down&&e.pointerId===down.id&&far(e))down=null},true);addEventListener('pointercancel',function(e){if(down&&e.pointerId===down.id)down=null},true);addEventListener('pointerup',function(e){if(!e.isTrusted||!down||e.pointerId!==down.id)return;const still=!far(e);down=null;if(still)pressed()},true);addEventListener('input',function(e){if(e.isTrusted)pressed()},true);addEventListener('click',function(e){if(e.isTrusted&&e.detail===0)pressed()},true);`

// 中身は英数字と記号だけなので、どの文字コードの HTML に足しても崩れない
const frameScriptWith = (withSurvey: boolean) =>
  `<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style><script>(function(){const k='${FRAME_MESSAGE}';function send(m){m.kind=k;parent.postMessage(m,'*')}${move}${press}${follow}${survey}addEventListener('message',function(e){const m=e.data;if(e.source!==parent||!m||m.kind!==k)return;if(m.measure===true&&laid()){try{send({measured:true,height:size(),scroll:at(),parts:survey()})}catch(x){}}if(typeof m.scrollTo==='number'){scrollTo(0,m.scrollTo);const i=inner();if(i)i.scrollTop=m.scrollTo-scrollY;tell()}if(m.ping===true)send({pong:true})});addEventListener('scroll',function(e){const t=e&&e.target;if(t&&t.nodeType===1&&t!==box){if(!wide(t))return;box=t;watch()}tell()},{capture:true,passive:true});function laid(){return innerWidth>0&&document.documentElement.getBoundingClientRect().width>0}function ready(n){if(!laid()&&n<40){setTimeout(function(){ready(n+1)},50);return}try{dispatchEvent(new Event('${BEFORE_MEASURE}'))}catch(e){}box=find();if(box)watch();last=at();const m={height:size(),scroll:last};${withSurvey ? 'if(laid()){try{m.parts=survey()}catch(x){}}' : ''}send(m)}if(document.readyState==='complete')ready(0);else addEventListener('load',function(){ready(0)})})()</script>`
const frameScript = frameScriptWith(false)
const surveyFrameScript = frameScriptWith(true)

/**
 * 出す HTML の中身。HTML の終わりに、上のスクリプトを足す（写さずに、つなげて出す）。
 * withSurvey が true の時（部品の地図を測る、見えない枠）だけ、開き終えた時に、部品の地図も測る。
 * UTF-16 の HTML（頭に FF FE か FE FF）には足さない（足すと崩れるため）
 */
export function htmlParts(bytes: Uint8Array<ArrayBuffer>, withSurvey = false): BlobPart[] {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return [bytes]
  return [bytes, withSurvey ? surveyFrameScript : frameScript]
}

/** 枠から届いた知らせ。height は、開き終えた時だけ付く。scroll は、送った位置（CSS の px） */
export type FrameReport = { height?: number; scroll: number }

/**
 * 枠から届いた知らせを読む。決めた形でない物は null。
 * 高さは、画面1つ分（viewHeight）より低い時は画面1つ分にし、上限より高い所は出さない。送った位置は 0 より小さくしない
 */
export function readFrameReport(data: unknown, viewHeight: number): FrameReport | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, height, scroll } = data as { kind?: unknown; height?: unknown; scroll?: unknown }
  if (kind !== FRAME_MESSAGE || typeof scroll !== 'number' || !Number.isFinite(scroll)) return null
  const report: FrameReport = { scroll: Math.max(0, scroll) }
  if (height !== undefined) {
    if (typeof height !== 'number' || !Number.isFinite(height)) return null
    report.height = Math.min(MAX_HTML_HEIGHT, Math.max(viewHeight, Math.ceil(height)))
  }
  return report
}

/**
 * 線と印の層を、どれだけ動かすか（画面の上の px）。中身を scroll だけ送り、scale で縮めて出している時。
 * 枠の中の中身は、上へ scroll × scale だけ動いて見えるので、層も同じだけ上へ動かす
 */
export function layerShift(scroll: number, scale: number): number {
  return -scroll * scale
}

/**
 * 開き終えた時の知らせから、部品の地図を読む（決まり「気づきが付いてくる」）。
 * 枠の中は、ほかの人が作った HTML なので、届いた値は、形・数・大きさを確かめてから使う。
 * 高さは、線の位置の割合の元になる高さ（readFrameReport と同じ直し方）。決めた形でない物は null
 */
export function readLayoutReport(data: unknown, width: number, viewHeight: number): Layout | null {
  const report = readFrameReport(data, viewHeight)
  if (!report || report.height === undefined) return null
  return checkLayout({ width, height: report.height, parts: (data as { parts?: unknown }).parts })
}

/** 枠に、この位置まで中身を送るように言う知らせ */
export function scrollOrder(scroll: number): { kind: string; scrollTo: number } {
  return { kind: FRAME_MESSAGE, scrollTo: scroll }
}

/** 枠に、足したスクリプトがまだ居るかを聞く知らせ（決まり「リンクで移る」: 別のサイトへ移ると、返事が来ない） */
export function pingOrder(): { kind: string; ping: true } {
  return { kind: FRAME_MESSAGE, ping: true }
}

/** 利用者が、枠の中の画面を触った知らせか */
export function isTouched(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { kind?: unknown }).kind === FRAME_MESSAGE && (data as { touched?: unknown }).touched === true
}

/** 利用者が、枠の中の画面を押した知らせか（決まり「触った後」） */
export function isPressed(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { kind?: unknown }).kind === FRAME_MESSAGE && (data as { pressed?: unknown }).pressed === true
}

/** 枠に、部品の地図を測って知らせるように言う知らせ（決まり「部品の枠と透ける電球」） */
export function measureOrder(): { kind: string; measure: true } {
  return { kind: FRAME_MESSAGE, measure: true }
}

/** 上の知らせ（部品の地図を測って）への返事か */
export function isMeasured(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { kind?: unknown }).kind === FRAME_MESSAGE && (data as { measured?: unknown }).measured === true
}

/**
 * アプリの中の URL の path が変わった知らせ（足したスクリプトではなく、組み立てた HTML の差し替えが送る。決まり「移った先の画面」）。
 * 枠の中は、ほかの人が作った HTML なので、形と大きさを確かめる。path を返す。そうでない物は null
 */
export function readScreenReport(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, screen } = data as { kind?: unknown; screen?: unknown }
  return kind === FRAME_MESSAGE && typeof screen === 'string' && isScreenPath(screen) ? screen : null
}

/** 上の知らせへの返事か */
export function isPong(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { kind?: unknown }).kind === FRAME_MESSAGE && (data as { pong?: unknown }).pong === true
}
