/* Kurame • lightweight relief animation. All coordinates are in the original PNG. */
(() => {
'use strict'
const W=2480, H=3508
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a)); return u*u*(3-2*u)}
const {sin,cos,exp}=Math
const bell=(x,y)=>exp(-x*x-y*y)
const mix=(a,b,k)=>a+(b-a)*k

// Bind coordinates are in the original illustration. A child rotates about
// its own pivot in bind space, then inherits its parent's world transform.
const HEAD_OFFSET=880
function joint(parent,x,y,angle) {
  const c=cos(angle),s=sin(angle)
  const a=parent.a*c-parent.b*s,b=parent.b*c+parent.a*s
  return {a,b,x:parent.x+(parent.a-a)*x-(parent.b-b)*y,
    y:parent.y+(parent.b-b)*x+(parent.a-a)*y}
}
function skeleton(o) {
  const f={world:{a:1,b:0,x:o.shift,y:o.lift}}
  const add=(name,parent,x,y,r)=>f[name]=joint(f[parent],x,y,r)
  add('pelvis','world',1090,1740,o.hips)
  add('waist','pelvis',1140,1510,o.sway)
  add('chest','waist',1240,1180,o.chest)
  add('neck','chest',1348,829,o.roll*.32)
  add('skull','neck',1340,716,o.roll*.68)
  // Counter-rotation at the tie keeps the end of the lock from swinging through the arm.
  add('lock','skull',1628,526,o.hair-.80*o.roll)
  add('tip','lock',1930,937,o.tip)
  add('clavicleL','chest',1330,863,o.shoulders)
  add('clavicleR','chest',1330,863,-o.shoulders)
  add('armL','clavicleL',1060,971,o.arm)
  add('armR','clavicleR',1543,1015,-.83*o.arm)
  add('foreL','armL',705,1188,o.elbow)
  add('foreR','armR',1710,1386,-.74*o.elbow)
  add('handL','foreL',355,1248,o.wrist)
  add('handR','foreR',1955,1704,-.85*o.wrist)
  add('thighL','pelvis',970,1760,o.thigh)
  add('thighR','pelvis',1252,1760,-.82*o.thigh)
  add('shinL','thighL',1030,2340,o.knee)
  add('shinR','thighR',1378,2300,-.74*o.knee)
  add('footL','shinL',1180,2980,o.ankle)
  add('footR','shinR',1590,2960,-.85*o.ankle)
  for(const x of [514,733,850,1295,1705])add('cord'+x,'pelvis',x,x===733?1890:2040,o.tassel)
  return f
}
function rig() {
  const nodes=[],indices=[]
  function bind(x,y,front,piece) {
    const weights={}
    function layer(name,k=1) {
      if(k<=0)return
      for(const b in weights)weights[b]*=1-k
      weights[name]=(weights[name]||0)+k
    }
    if(front)layer('skull')
    else if(piece==='hair'){
      layer('lock')
      layer('tip',smooth(770,1110,y))
    }
    else {
      layer('pelvis')
      layer('waist',1-smooth(1460,1800,y))
      layer('chest',1-smooth(1120,1490,y))
      layer('neck',1-smooth(736,826,y))
      const left=x<1290, side=left?'L':'R'
      const arm=left
        ? (1-smooth(948,1070,x+(y-1030)*.29))*smooth(740,1000,y)*(1-smooth(1380,1490,y))
        : smooth(1420,1550,x-(y-1100)*.28)*smooth(864,1090,y)*(1-smooth(1760,1950,y))
      const progress=left?1060-x:y-1015
      const elbow=smooth(238,470,progress),wrist=smooth(638,750,progress)
      const shoulder=left?1-smooth(1060,1280,x):smooth(1380,1560,x)
      layer('clavicle'+side,shoulder*smooth(804,905,y)*(1-smooth(1030,1240,y)))
      layer('arm'+side,arm)
      layer('fore'+side,elbow*arm)
      layer('hand'+side,wrist*arm)
      const legSide=piece==='R'?'R':'L'
      const leg=smooth(2190,2490,y)*smooth(784,955,x)*(1-smooth(1475,1650,x))
      layer('thigh'+legSide,leg)
      layer('shin'+legSide,leg*smooth(2200,2470,y))
      layer('foot'+legSide,smooth(2830,3080,y))
      for(const x0 of [514,733,850,1295,1705]){
        const h=x0===733?2070:x0===850?2340:x0===1295?2410:2320
        layer('cord'+x0,(1-smooth(85,158,Math.abs(x-x0)))*(1-smooth(105,194,Math.abs(y-h))))
      }

    }
    const bones=Object.entries(weights).filter(([,k])=>k>0)
    function socket(cx,cy){
      const u=x-cx,v=y-cy
      return 1-smooth(1,1.78,Math.max(Math.abs(.932*u-.362*v)/98,Math.abs(.362*u+.932*v)/72))
    }
    const eye=front?Math.max(socket(1168,651),socket(1372,574)):0
    const u=x-1260,v=y-536
    const relief=56+128*bell(u/334,v/316)+24*bell(u/250,(v-68)/196)+41*bell((u+4)/46,(v-131)/62)
    const z=mix(relief,28,smooth(1490,1620,x)*(1-smooth(494,523,y)))
    // Lower jaw travels much less than the front of the face when nodding.
    return {x,y,front,bones,eye,z,face:1-.61*smooth(631,824,y),
      mouth:bell((x-1301)/55,(y-728)/40)*(1-eye)}
  }
  // Split along the clear space around the lock and between the lower legs.
  // Vertices are shared within each piece but not across articulated edges.
  function grid(x0,y0,x1,y1,step,front=false) {
    const map=new Map()
    function corner(x,y,piece){
      const key=piece+':'+x+':'+y
      if(!map.has(key)){
        map.set(key,nodes.length);nodes.push(bind(x,y,front,piece))
      }
      return map.get(key)
    }
    for(let y=y0;y<y1;y+=step)for(let x=x0;x<x1;x+=step){
      if(!front&&y<890&&x<1020)continue
      const cx=x+step/2,cy=y+step/2
      const hair=cy<1440&&cx>1555+.438*(cy-512)
      const piece=front?'head':hair?'hair':cx<Math.min(1390,1195+(cy-2270)*.25)?'L':'R'
      const u=Math.min(x1,x+step),v=Math.min(y1,y+step)
      const a=corner(x,y,piece),b=corner(u,y,piece),c=corner(x,v,piece),d=corner(u,v,piece)
      indices.push(a,b,c,c,b,d)
    }
  }
  grid(0,500,W,H,30)
  const headStart=nodes.length
  grid(880,80,1880,880,10,true)
  const vertices=new Float32Array(nodes.length*4)
  nodes.forEach(({x,y,front},i)=>{vertices[i*4+2]=(x-(front?HEAD_OFFSET:0))/W;vertices[i*4+3]=y/H})
  function pose(o) {
    const f=skeleton(o)
    const cy=cos(o.yaw),sy=sin(o.yaw),cp=cos(o.pitch),sp=sin(o.pitch)
    const eyeX=179*sy,eyeY=56*(cp-1)+179*cy*sp
    let j=0
    for(const p of nodes){
      let x=p.x,y=p.y
      if(p.front){
        const dx=x-1280,dy=y-555
        x+=mix((dx*(cy-1)+p.z*sy)*p.face,eyeX,p.eye)
        y+=mix((dy*(cp-1)+(p.z*cy-dx*sy)*sp)*p.face,eyeY,p.eye)
        y+=o.happy*p.mouth*(724-p.y)*.17
      }
      let a=0,b=0
      for(let k=0;k<p.bones.length;k++){
        const pair=p.bones[k],m=f[pair[0]],weight=pair[1]
        a+=(m.a*x-m.b*y+m.x)*weight
        b+=(m.b*x+m.a*y+m.y)*weight
      }
      vertices[j]=a;vertices[j+1]=b;j+=4
    }
    return f
  }
  return {pose,vertices,headStart,indices:new Uint16Array(indices)}
}

// Bake translucent indigo washes once, in UV space. Registration follows each
// bone and does not swim with the view. Source-atop preserves the PNG silhouette.
function lightLayers(image) {
  const art=document.createElement('canvas')
  art.width=image.naturalWidth;art.height=image.naturalHeight
  const g=art.getContext('2d')
  g.drawImage(image,0,0)
  g.scale(art.width/W,art.height/H)
  g.globalCompositeOperation='source-atop'
  function shade(path,coords,stops) {
    const gradient=g.createLinearGradient(...coords)
    for(const [at,alpha] of stops) gradient.addColorStop(at,'rgba(22,23,77,'+alpha+')')
    g.fillStyle=gradient
    g.fill(new Path2D(path))
  }
  // Lock emerging behind the large bulb. The join is darkest, the tip catches light.
  shade('M1607 513H2200V1450H1960Q1885 922 1607 590Z',
    [1640,525,2110,1380],[[0,.43],[.26,.31],[.74,.19],[1,.11]])
  // Recessed side locks, below the jaw and just behind the collar.
  shade('M912 573L982 562Q989 663 1048 703L1030 884H900Z',
    [968,576,1014,855],[[0,0],[.52,.25],[1,.1]])
  shade('M1463 684L1534 542L1591 538V708Z',
    [1460,624,1590,625],[[0,.24],[1,.05]])
  shade('M1281 798Q1312 811 1348 786L1411 739L1410 822L1320 840L1292 819Z',
    [1330,776,1349,831],[[0,.36],[.6,.16],[1,0]])
  // Raised collar casts a small contact shadow over the bodice.
  shade('M1048 933 Q1124 1093 1254 1095 Q1403 1101 1494 1078 L1452 1220 L1044 1203Z',
    [1272,1086,1262,1170],[[0,.26],[.6,.07],[1,0]])
  // Receding sleeve and glove, separated from the brighter foreground sleeve.
  shade('M18 963L1004 886L1040 890Q1041 937 1079 988L995 1225L793 1450L0 1535Z',
    [1120,990,182,1393],[[0,.08],[.31,.155],[.89,.237],[1,.24]])
  // Interior of the skirt and the leg behind the near knee.
  shade('M472 1980 Q838 1744 1520 2139L1710 2215L1740 2390L403 2470Z',
    [1090,1890,1032,2168],[[0,.21],[.59,.11],[1,0]])
  shade('M1173 2002L1394 2109L1492 2307L1895 3000L1503 3418L1274 2640L1298 2251Z',
    [1490,2100,1601,3142],[[0,.23],[.47,.18],[1,.105]])
  // Split exactly along the underside of the jaw, keeping its red line on the head.
  // The neck below is extended under the chin so turning cannot open a hole.
  const cut=new Path2D('M880 80 H1880 V509 H1605 V701 L1450 707 L1419 730 Q1369 780 1324 802 Q1309 805 1280 799 L1150 790 L1060 800 L1021 871 H880Z')
  const face=document.createElement('canvas')
  face.width=Math.round(1000*art.width/W);face.height=Math.ceil(880*art.height/H)
  const t=face.getContext('2d'),sx=art.width/W,sy=art.height/H
  t.scale(sx,sy);t.translate(-HEAD_OFFSET,0);t.clip(cut)
  t.drawImage(art,0,0,W,H)
  g.globalCompositeOperation='destination-out'
  g.fillStyle='black';g.strokeStyle='black';g.lineWidth=3;g.fill(cut);g.stroke(cut)
  g.globalCompositeOperation='source-over'
  const neck=new Path2D('M1281 682 Q1289 744 1291 804 L1299 815 L1317 824 Q1374 811 1408 789 L1416 690Z')
  const skin=g.createLinearGradient(1322,730,1360,814)
  skin.addColorStop(0,'#963b4b');skin.addColorStop(.55,'#b75e67')
  skin.addColorStop(.79,'#d18e8b');skin.addColorStop(1,'#e89e90')
  g.fillStyle=skin;g.fill(neck)
  g.strokeStyle='#823246';g.lineWidth=4
  g.stroke(new Path2D('M1281 682 Q1289 744 1291 804 M1416 690 L1408 789'))
  g.setTransform(1,0,0,1,0,0)
  g.drawImage(face,0,0)
  return art
}

// Curves run left to right in image space. Each control point travels down
// on closing. The lower lash line and all iris pixels stay in place.
const lids=[
  {x:1168,y:652,side:-1,
   mask:'M1086 650 Q1099 640 1106 629 L1105 614 Q1114 623 1128 611 Q1175 593 1206 603 C1226 611 1237 640 1240 662 Q1238 677 1222 683 Q1181 701 1159 709 Q1129 708 1113 687 L1101 669Z',
   xs:[1104,1138,1197,1234],open:[655,613,594,645],shut:[673,700,684,656]},
  {x:1375,y:577,side:1,
   mask:'M1303 550 Q1311 547 1321 543 Q1330 535 1345 531 L1355 531 L1367 528 Q1378 525 1388 525 L1415 523 L1423 520 L1435 535 Q1438 560 1426 602 Q1425 610 1419 611 Q1397 616 1383 624 Q1362 632 1351 634 Q1321 630 1315 596 Q1301 581 1303 550Z',
   xs:[1315,1345,1402,1426],open:[575,534,521,543],shut:[599,611,603,563]}
]
function lidAt(eye,close){
  return eye.open.map((v,i)=>mix(v,eye.shut[i],close))
}
function makeExpression(image) {
  const c=document.createElement('canvas'),base=c.getContext('2d')
  const k=image.width/W,l=image.height/H
  const left=Math.floor((1050-HEAD_OFFSET)*k),top=Math.floor(474*l)
  c.width=Math.ceil(428*k);c.height=Math.ceil(314*l)
  // Supersample just the moving lines. The original iris pixels are never rescaled.
  const detail=document.createElement('canvas'),g=detail.getContext('2d')
  const scale=4
  const half=document.createElement('canvas')
  half.width=c.width*2;half.height=c.height*2
  const reducer=half.getContext('2d')
  detail.width=c.width*scale;detail.height=c.height*scale
  const areas=lids.map(eye=>new Path2D(eye.mask))
  function wash(x,y,rx,ry,angle,color,alpha){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(rx,ry)
    const tint=g.createRadialGradient(0,0,0,0,0,1)
    tint.addColorStop(0,'rgba('+color+','+alpha+')')
    tint.addColorStop(1,'rgba('+color+',0)')
    g.fillStyle=tint;g.fillRect(-1,-1,2,2);g.restore()
  }
  function drawLid(eye,i,q) {
    const {x,y,xs,side}=eye
    const ys=lidAt(eye,q),[a,b,d,e]=xs,[u,v,w,z]=ys
    const settle=smooth(.57,.98,q)
    // Travel from the inside corner toward the outer lashes for both eyes.
    function trace(t){
      const m=side<0?1-t:t,n=1-m
      return [xs,ys].map(h=>n*n*n*h[0]+3*n*n*m*h[1]+3*n*m*m*h[2]+m*m*m*h[3])
    }
    // Parametric ribbon with tapered ends. Vertical offsets leave the lid path intact.
    function ribbon(start,end,offset,width,ink) {
      const shape=new Path2D()
      for(let j=0;j<=64;j++){
        const s=j<=32?j/32:(64-j)/32
        const t=mix(start,end,s),[px,py]=trace(t)
        const yy=py+offset(t,s)+(j<=32?-1:1)*width(t,s)
        if(!j)shape.moveTo(px,yy);else shape.lineTo(px,yy)
      }
      shape.closePath();g.fillStyle=ink;g.fill(shape)
    }
    g.save()
    g.clip(areas[i])
    const cover=new Path2D()
    cover.moveTo(a-25,u);cover.lineTo(a,u);cover.bezierCurveTo(b,v,d,w,e,z)
    cover.lineTo(e+22,z);cover.lineTo(e+22,y-105);cover.lineTo(a-25,y-105);cover.closePath()
    // Reconstruct warm skin underneath the painted upper lashes. Leave the
    // lower rim fixed while the eye is open, then absorb its colour into the lid.
    const skin=g.createLinearGradient(x-17,y-60,x+26,y+53)
    skin.addColorStop(0,'#ffddd5');skin.addColorStop(.45,'#ffede7')
    skin.addColorStop(.72,'#ffe9e3');skin.addColorStop(1,'#ffcec4')
    g.fillStyle=skin
    g.globalAlpha=smooth(0,.11,q)
    g.fill(cover)
    if(side<0){
      // Pick up the two old outer strokes as soon as the new lashes pass them.
      g.globalAlpha=smooth(.02,.35,q)
      g.fill(new Path2D('M1090 653 Q1102 648 1119 646 Q1118 665 1134 687 L1111 688Z'))
    }
    g.globalAlpha=smooth(.72,.965,q)
    g.fillRect(x-106,y-98,220,200)
    g.globalAlpha=smooth(0,.26,q)
    g.clip(cover)
    const [cx,cy]=trace(.52)
    wash(cx,cy-19,82,38,-.36,'253,145,133',.21)
    wash(cx-4,cy-24,43,14,-.36,'255,248,226',.57)
    wash(x+side*49,y+4,34,45,-.36,'212,96,93',.17)
    // A light curved fold, interrupted at both ends.
    ribbon(.13,.85,(t,s)=>-10-8*sin(Math.PI*s),(_,s)=>1.45*sin(Math.PI*s),'rgba(176,65,65,.36)')
    g.restore()

    g.save()
    g.globalAlpha=smooth(0,.12,q)
    // Restore the tips of the fringe in front of the covered right eye.
    if(i===1){
      g.fillStyle='#975214'
      g.fill(new Path2D('M1326 532 L1339 527 Q1340 544 1336 546 Q1331 549 1326 532 M1345 529 L1353 528 L1356 536 Q1355 540 1351 538Z'))
      g.fillStyle='#ffe483'
      g.fill(new Path2D('M1339 531 L1347 530 L1350 538 Q1344 534 1339 542Z'))
    }
    if(settle>0){
      g.save()
      g.globalAlpha=settle
      if(i===0){
        wash(1191,693,60,11,-.44,'255,195,185',.83)
        wash(1161,705,18,7,-.38,'255,213,202',.62)
      }else{
        wash(1383,621,54,13,-.31,'255,201,191',.84)
        wash(1357,630,27,10,-.31,'255,216,206',.7)
      }
      g.restore()
    }
    const [ox,oy]=trace(1),[ix,iy]=trace(0)
    const liner=g.createLinearGradient(ix,iy,ox,oy)
    liner.addColorStop(0,'#a54649');liner.addColorStop(.23,'#56273d')
    liner.addColorStop(.58,'#292039');liner.addColorStop(1,'#191729')
    const bulge=t=>Math.pow(Math.max(0,sin(Math.PI*t)),.76)
    const weight=t=>bulge(t)*(3.2+4.6*t)+1.16*t
    // Warm contact shadow under the rim, followed by the ink and its blue reflection.
    ribbon(0,1,()=>3.8,t=>weight(t)+2*bulge(t),'rgba(205,84,87,.25)')
    ribbon(0,1,()=>0,weight,liner)
    ribbon(.38,.96,t=>-weight(t)*.38,(_,s)=>2.1*sin(Math.PI*s),'#45416c')
    ribbon(.64,.9,t=>-weight(t)*.39,(_,s)=>1.34*sin(Math.PI*s),'#87cee3')
    // The tips grow out of the curve at different positions, along its tangent.
    function flick(t,length,rise,size){
      const [px,py]=trace(t),[tx,ty]=trace(t-.07)
      const slope=Math.atan2(py-ty,Math.abs(px-tx))
      g.save();g.translate(px,py);g.scale(side,1);g.rotate(slope*.74)
      g.beginPath();g.moveTo(-size,-size*.71)
      g.quadraticCurveTo(length*.62,1,length,-rise)
      g.quadraticCurveTo(length*.55,size*1.05,-size,size*.69)
      g.closePath();g.fillStyle='#191729';g.fill();g.restore()
    }
    flick(.932,side<0?22:19,8.5,5.8)
    flick(.884,side<0?20:17,-3.5,4.8)
    flick(.785,15,-9.1,3.6)
    // Restrained flecks of the gold found on the original upper lash.
    for(const [t,r] of [[.445,2.9],[.52,1.7]]){
      const [hx,hy]=trace(t)
      g.beginPath();g.ellipse(hx,hy-1.3,r,r*.68,-.34,0,Math.PI*2)
      g.fillStyle='#f7cf78';g.fill()
    }
    if(settle>0) {
      g.globalAlpha=settle
      wash(cx,cy+7,51,10,-.36,'255,139,122',.1)
    }
    g.restore()
  }
  let last=''
  return {c,left,top,paint(close,joy){
    close=Math.round(close*48)/48;joy=Math.round(joy*16)/16
    const key=close+','+joy
    if(key===last)return false
    last=key
    base.clearRect(0,0,c.width,c.height);base.drawImage(image,-left,-top)
    if(close>0){
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,detail.width,detail.height)
      g.setTransform(scale*k,0,0,scale*l,-scale*(left+HEAD_OFFSET*k),-scale*top)
      lids.forEach((eye,i)=>drawLid(eye,i,close))
      // Two exact 2:1 box reductions average a 4 × 4 footprint per pixel.
      reducer.clearRect(0,0,half.width,half.height)
      reducer.drawImage(detail,0,0,half.width,half.height)
      base.drawImage(half,0,0,c.width,c.height)
    }
    base.save()
    base.setTransform(k,0,0,l,-left-HEAD_OFFSET*k,-top)
    if(joy>0)for(const [x,y] of [[1190,724],[1385,649]]){
      const pink=base.createRadialGradient(x,y,3,x,y,61)
      pink.addColorStop(0,'rgba(255,100,105,'+joy*.32+')');pink.addColorStop(1,'rgba(255,110,120,0)')
      base.fillStyle=pink;base.fillRect(x-61,y-61,122,122)
    }
    base.restore()
    return true
  }}
}

function gpu(canvas,image,mesh,patch,gl) {
  const program=gl.createProgram()
  function compile(type,source) {
    const shader=gl.createShader(type)
    gl.shaderSource(shader,source);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  compile(gl.VERTEX_SHADER,`
    attribute vec4 point;
    uniform vec4 view;
    varying vec2 uv;
    void main(){
      gl_Position=vec4((point.xy-view.xy)*view.zw,0.,1.);
      uv=point.zw;
    }`)
  compile(gl.FRAGMENT_SHADER,`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 uv;
    uniform sampler2D art;
    uniform float flash;
    uniform vec2 footprint;
    void main(){
      vec4 color;
      if(footprint.x>0.){
        vec2 flipped=vec2(footprint.x,-footprint.y);
        color=.25*(texture2D(art,uv+footprint)+texture2D(art,uv-footprint)
                  +texture2D(art,uv+flipped)+texture2D(art,uv-flipped));
      }else color=texture2D(art,uv);
      vec2 d=(uv-vec2(.3226,.089))*vec2(11.,15.);
      float glow=max(0.,1.-dot(d,d)*.77);
      color.rgb+=flash*glow*color.a*vec3(.36,.39,.19);
      gl_FragColor=color;
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  const view=gl.getUniformLocation(program,'view'),flash=gl.getUniformLocation(program,'flash')
  const footprint=gl.getUniformLocation(program,'footprint')
  const tex=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  const verts=gl.createBuffer(),tris=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,verts)
  gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices.byteLength,gl.DYNAMIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,tris)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW)
  const loc=gl.getAttribLocation(program,'point')
  gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,4,gl.FLOAT,false,0,0)
  return {
    draw(v,changed,light) {
      if(changed) gl.texSubImage2D(gl.TEXTURE_2D,0,patch.left,patch.top,gl.RGBA,gl.UNSIGNED_BYTE,patch.c)
      gl.viewport(0,0,canvas.width,canvas.height); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform4f(view,v.cx,v.cy,2*v.scale/v.w,-2*v.scale/v.h)
      gl.uniform1f(flash,light)
      const pixel=v.w/(v.scale*canvas.width)
      const offset=.25*pixel*smooth(1.65,2.9,pixel)
      gl.uniform2f(footprint,offset/W,offset/H)
      gl.bufferSubData(gl.ARRAY_BUFFER,0,mesh.vertices)
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0)
    },
    free(){gl.deleteTexture(tex);gl.deleteBuffer(verts);gl.deleteBuffer(tris);gl.deleteProgram(program)}
  }
}

// Canvas 2D fallback. Rasterize the same grid into horizontal spans, at lower resolution.
function software(canvas,image,mesh,patch) {
  const g=canvas.getContext('2d'),src=document.createElement('canvas')
  const w=src.width=image.width,h=src.height=image.height
  const s=src.getContext('2d',{willReadFrequently:true})
  s.drawImage(image,0,0)
  const tex=new Uint32Array(s.getImageData(0,0,w,h).data.buffer)
  const {indices,vertices:vs}=mesh
  // Bilinear filtering keeps small eye highlights stable between pixel boundaries.
  function blend(a,b,k){
    const t=256-k,m=0xff00ff
    return ((((a&m)*t+(b&m)*k)>>>8)&m)|((((a>>>8)&m)*t+((b>>>8)&m)*k)&0xff00ff00)
  }
  let frame,pixels
  const xy=new Float32Array(vs.length)
  return {free(){},draw(v,changed){
    const width=canvas.width,height=canvas.height
    if(!frame||frame.width!==width||frame.height!==height) {
      frame=g.createImageData(width,height); pixels=new Uint32Array(frame.data.buffer)
    }
    if(changed) {
      const pw=patch.c.width,ph=patch.c.height
      const tile=new Uint32Array(patch.c.getContext('2d').getImageData(0,0,pw,ph).data.buffer)
      for(let y=0;y<ph;y++) tex.set(tile.subarray(y*pw,(y+1)*pw),(patch.top+y)*w+patch.left)
    }
    pixels.fill(0)
    for(let i=0;i<vs.length;i+=4){
      xy[i]=(vs[i]-v.cx)*v.scale*width/v.w+width/2
      xy[i+1]=(vs[i+1]-v.cy)*v.scale*height/v.h+height/2
      xy[i+2]=vs[i+2]*w;xy[i+3]=vs[i+3]*h
    }
    for(let i=0;i<indices.length;i+=3){
      let a=indices[i]*4,b=indices[i+1]*4,c=indices[i+2]*4
      if(xy[a+1]>xy[b+1]) [a,b]=[b,a]
      if(xy[b+1]>xy[c+1]) [b,c]=[c,b]
      if(xy[a+1]>xy[b+1]) [a,b]=[b,a]
      const y1=Math.min(height,Math.ceil(xy[c+1]))
      for(let y=Math.max(0,Math.ceil(xy[a+1]));y<y1;y++){
        const d=y<xy[b+1]?a:b,e=d===a?b:c
        const t=(y-xy[a+1])/(xy[c+1]-xy[a+1]),f=(y-xy[d+1])/(xy[e+1]-xy[d+1])
        const x0=mix(xy[a],xy[c],t),x1=mix(xy[d],xy[e],f)
        const start=Math.max(0,Math.ceil(Math.min(x0,x1))),stop=Math.min(width,Math.ceil(Math.max(x0,x1)))
        if(start>=stop)continue
        const u=mix(xy[a+2],xy[c+2],t),r=mix(xy[a+3],xy[c+3],t)
        const du=(mix(xy[d+2],xy[e+2],f)-u)/(x1-x0),dr=(mix(xy[d+3],xy[e+3],f)-r)/(x1-x0)
        for(let x=start;x<stop;x++){
          const a=u+du*(x-x0)-.5,b=r+dr*(x-x0)-.5
          const ix=a|0,iy=b|0,off=iy*w+ix,fx=((a-ix)*256)|0,fy=((b-iy)*256)|0
          const rgba=blend(blend(tex[off],tex[off+1],fx),blend(tex[off+w],tex[off+w+1],fx),fy)
          const dest=y*width+x,alpha=rgba>>>24
          if(alpha===255||!pixels[dest])pixels[dest]=rgba
          else if(alpha) pixels[dest]=blend(pixels[dest],rgba,alpha+1)|0xff000000
        }
      }
    }
    g.putImageData(frame,0,0)
  }}
}

// pre-11 additions (all optional; the defaults keep the original behaviour):
//   pad    margin around the full-body picture, as a fraction of the canvas on each side (0 keeps the demo layout).
//          With pad>0 the picture fills exactly the canvas minus the margin, so a canvas drawn larger than its
//          box (CSS inset:-x%) shows the picture on the box and leaves room for hair and arms to move.
//   input  element that receives pointerdown/up/cancel (default: the canvas), so the canvas itself can be pointer-events:none.
//   track  element that receives pointermove for looking at the pointer (default: input). Pass window to follow the cursor everywhere.
//   reach  how far, in canvas widths, the pointer must be for the full head turn (default 1).
function mount(canvas,image,{onFrame=()=>{},onAction=()=>{},full=false,force2d=false,pad=0,input=canvas,track=input,reach=1}={}) {
  const mesh=rig()
  const refs=[[1260,502],[1680,315],[1260,280]].map(([x,y])=>{
    let best=Infinity,at=0
    for(let i=mesh.headStart*4;i<mesh.vertices.length;i+=4){
      const d=(mesh.vertices[i+2]*W+HEAD_OFFSET-x)**2+(mesh.vertices[i+3]*H-y)**2
      if(d<best){best=d;at=i}
    }
    return at
  })
  const abort=new AbortController()
  const listen=(obj,event,fn)=>obj.addEventListener(event,fn,{signal:abort.signal})
  const gl=!force2d && canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'})
  function renderer(){
    const art=lightLayers(image)
    const patch=makeExpression(art)
    const device=gl?gpu(canvas,art,mesh,patch,gl):software(canvas,art,mesh,patch)
    return {patch,device}
  }
  let {patch,device}=renderer()
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  let still=media.matches,visible=true,lost=false,disposed=false
  let id=0,previous=0,t=0,nextBlink=2.1,blinkStart=-5
  let action='',age=0,hold=null,stroke=0,direction=0,lastPt=null
  let pointer=null,lastMove=-5,zoom=Number(full),w=0,h=0,head,bulb,scale
  const springs={}
  function spring(name,target,speed,dt,damping=.85){
    const s=springs[name]??={x:0,v:0}
    const steps=Math.ceil(dt*100)
    for(let i=0;i<steps;i++){
      const a=(target-s.x)*speed*speed-2*damping*speed*s.v
      s.v+=a*dt/steps;s.x+=s.v*dt/steps
    }
    return s.x
  }
  function place(i,view) {
    return {x:w/2+(mesh.vertices[i]-view.cx)*scale,y:h/2+(mesh.vertices[i+1]-view.cy)*scale}
  }
  function render(dt) {
    if(!w||!h||lost||disposed) return
    if(!still) {
      t+=dt; age+=dt
      if(t>=nextBlink){blinkStart=t;nextBlink=t+2.9+1.6*(1+sin(5.8*t))}
      if(!hold&&age>({pet:1.85,think:3.5,idea:2.25}[action]||1e9)) setAction('')
    }
    const move=still?0:1
    const tick=(name,to,speed=10,d=.85)=>move*spring(name,to,speed,dt,d)
    const pet=tick('pet',Number(action==='pet'&&(hold!==null||age<1.28)),15)
    const think=tick('think',Number(action==='think'&&age<2.91),9)
    const idea=tick('idea',Number(action==='idea'&&age<1.59),14,.63)
    const look=pointer?1-smooth(1.7,3,t-lastMove):0
    const active=clamp(1-think-idea-pet)
    // No autonomous tracking of the irises. A quiet rest pose, then a deliberate
    // pan of the whole head with damping when the pointer leaves the centre.
    const pan=tick('pan',(pointer?.x||0)*look*active+think*(-.54+.14*sin(age*3.9))+idea*.42,10,1)
    const tilt=tick('tilt',(pointer?.y||0)*look*active-think*.62-idea*.44,10,1)
    const breath=move*sin(1.78*t)
    stroke*=exp(-dt*5)
    const rub=tick('rub',hold?clamp(direction*.54+stroke,-1,1):sin(age*6)*pet*.67,14,.95)
    const shift=move*(2.6*sin(t*.85)+3*pan+rub*4)
    const roll=move*(.018+.009*sin(t*.87)+.032*pan+pet*(.043+.065*rub)+think*(.082+.035*sin(age*4.1))-idea*.057)
    const hair=tick('hair',.24*roll-.018*pan+.023*sin(t*1.43),7,.79)
    const elapsed=t-blinkStart
    const blink=smooth(0,.126,elapsed)*(1-smooth(.172,.348,elapsed))
    const joy=still?Number(action==='pet'):clamp(pet*1.36)
    const closed=still?joy:Math.max(blink,smooth(.035,.92,pet))
    const light=still?Number(action==='idea'):clamp(idea+.29*pet)
    const reach=tick('reach',.024*pet+.074*idea-.012*think,8,.87)
    const stride=tick('stride',.025*sin(t*1.33)+.022*pet-.034*idea,5,.85)
    const o={yaw:.152*pan,pitch:.106*tilt+.06*pet-.018*idea,roll,shift,happy:joy,
      lift:move*(-5*breath-15*idea+10*pet+6*sin(.98*t)),
      hips:move*(.006*sin(t*.93)-.004*pan),sway:move*(.005*pan+.005*rub+.003*breath),
      chest:move*(.006*pan+.009*rub+.007*think+.004*sin(t*.85)),
      shoulders:move*(.009*breath+.008*pet+.015*idea),
      hair,tip:tick('tip',hair*.46+.012*sin(t*1.43-.42),6,.76),
      arm:move*(.019*sin(t*1.65)+reach),
      elbow:tick('elbow',.031*sin(t*1.65-.53)+.72*reach+.023*think,8,.85),
      wrist:tick('wrist',.048*sin(t*1.65-1)+1.16*reach+.025*rub,8,.75),
      thigh:stride,knee:tick('knee',-stride*.95+.023*sin(t*1.33-.8)-.045*idea,6,.85),
      ankle:tick('ankle',.042*sin(t*1.33-1.42)+.065*idea-.02*pet,6,.82),
      tassel:tick('tassel',-.018*pan+.018*sin(1.64*t)-rub*.031,6,.62)}
    mesh.pose(o)
    zoom=still?Number(full):mix(zoom,Number(full),1-exp(-dt*9))
    if(Math.abs(zoom-Number(full))<.001)zoom=Number(full)
    const portrait=1-smooth(.5,1.02,w/h)
    const closeScale=Math.min(w/1210,h/mix(1420,1860,portrait))
    const farTop=pad?h*pad:Math.min(h*.05,52)
    const farSpace=pad?h*pad:w<720?Math.min(168,h*.115+81):Math.min(123,h*.1+45)
    const farScale=pad?Math.min(w*(1-2*pad)/W,h*(1-2*pad)/H):Math.min(w/2510,Math.max(90,h-farSpace-farTop)/3508)
    scale=mix(closeScale,farScale,zoom)
    const top=mix(h*mix(.023,.146,portrait),farTop,zoom)
    const view={cx:mix(1260+portrait*74,1240,zoom),cy:(h/2-top)/scale,scale,w,h}
    device.draw(view,patch.paint(closed,joy),light)
    head=place(refs[0],view);bulb=place(refs[1],view)
    onFrame({head,bulb,crown:place(refs[2],view),scale,light,joy,action,age,zoom,still,t,w,h})
  }
  function frame(now) {
    id=0
    if(!previous||now-previous>=(gl?31:47)){
      render(previous?Math.min(.068,(now-previous)/1000):.016)
      previous=now
    }
    schedule()
  }
  function schedule(){
    if(!id&&!disposed&&!lost&&visible&&!document.hidden&&!still)id=requestAnimationFrame(frame)
  }
  function refresh() {
    cancelAnimationFrame(id);id=0;previous=0
    if(visible&&!document.hidden&&!lost){render(0);schedule()}
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight
    if(!w||!h)return
    const d=Math.min(devicePixelRatio||1,gl?2:1,Math.sqrt((gl?2100000:640000)/(w*h)))
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
    refresh()
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas)
  const intersection=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh()})
  intersection.observe(canvas)
  listen(document,'visibilitychange',refresh)
  listen(canvas,'webglcontextlost',e=>{e.preventDefault();lost=true;refresh()})
  listen(canvas,'webglcontextrestored',()=>{({patch,device}=renderer());lost=false;refresh()})
  function setAction(name){
    if(!['','pet','think','idea'].includes(name))return
    action=name;age=0;onAction(action)
    if(still)render(0)
  }
  function setStill(value) {
    still=value;hold=null;stroke=0;direction=0;pointer=null
    for(const s of Object.values(springs)){s.x=0;s.v=0}
    setAction('');refresh()
  }
  listen(media,'change',()=>setStill(media.matches))
  function point(e) {
    const rect=canvas.getBoundingClientRect()
    return {x:e.clientX-rect.left,y:e.clientY-rect.top}
  }
  function hit(p){
    if(!head)return ''
    if(Math.hypot(p.x-bulb.x,p.y-bulb.y)<Math.max(24,178*scale))return 'idea'
    if(Math.hypot((p.x-head.x)/Math.max(42,350*scale),(p.y-head.y)/Math.max(42,306*scale))<1.04)return 'pet'
    return ''
  }
  listen(input,'pointerdown',e=>{
    if(hold!==null||!e.isPrimary||e.button!==0)return
    const p=point(e),target=hit(p)
    if(!target)return
    if(target==='pet'){
      hold=e.pointerId;lastPt=p;direction=0;stroke=0
      input.setPointerCapture(e.pointerId)
    }
    setAction(target)
  })
  listen(track,'pointermove',e=>{
    if(!head||!e.isPrimary||(!visible&&hold===null)||document.hidden)return
    const p=point(e)
    pointer={x:clamp((p.x-w*.5)/(w*.41*reach),-1,1),y:clamp((p.y-h*(full?.18:.39))/(h*.43*reach),-1,1)}
    lastMove=t
    if(hold===e.pointerId){
      stroke=clamp(stroke+(p.x-lastPt.x)/(scale*164),-1,1)
      direction=clamp((p.x-head.x)/(scale*240),-1,1)
      lastPt=p
    }
    input.style.cursor=hold!==null?'grabbing':({pet:'grab',idea:'pointer'}[hit(p)]||'default')
  })
  function release(e){
    if(hold===null||(e.pointerId!==undefined&&hold!==e.pointerId))return
    hold=null;direction=0;age=Math.min(.88,age)
    input.style.cursor='default'
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(input,event,release)
  listen(window,'blur',release)
  if(track===input)listen(input,'pointerleave',()=>{if(hold===null)pointer=null})
  try{resize()}catch(e){abort.abort();observer.disconnect();intersection.disconnect();device.free();throw e}  // pre-11: do not leak listeners when the first draw fails
  return {
    act:setAction,setStill,setFull(value){full=!!value;refresh()},
    get still(){return still},get full(){return full},get mode(){return gl?'webgl':'2d'},
    destroy(){
      disposed=true;cancelAnimationFrame(id);abort.abort();intersection.disconnect();observer.disconnect();device.free()
    }
  }
}
window.Kurame={mount}
})()


