import * as T from './three.mjs';

const TAU = Math.PI * 2;
const clamp = T.MathUtils.clamp;
const damp = T.MathUtils.damp;

function painted(width, height, paint) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  paint(c.getContext('2d'), width, height);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Rounded edges with planar faces, including UVs for the veneer.
function cabinet(w, h, d, radius) {
  const geo = new T.BoxGeometry(w,h,d,12,12,12);
  const { position:p, normal:n, uv } = geo.attributes;
  const v = new T.Vector3(), edge = v.clone();
  const limit = new T.Vector3(w/2-radius,h/2-radius,d/2-radius);
  const min = limit.clone().negate();
  for (let i=0; i<p.count; i++) {
    v.fromBufferAttribute(p,i);
    edge.copy(v).clamp(min,limit);
    v.sub(edge).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
    edge.addScaledVector(v,radius);
    p.setXYZ(i,edge.x,edge.y,edge.z);
    uv.setXY(i,Math.abs(v.x)>.95 ? edge.z/d+.5 : edge.x/w+.5,
      Math.abs(v.y)>.95 ? .5-edge.z/d : edge.y/h+.5);
  }
  return geo;
}

function buildDeck(scene,mode) {
  const root = new T.Group();
  scene.add(root);
  function put(parent,obj,x,y,z) {
    obj.position.set(x,y,z);
    parent.add(obj);
    return obj;
  }
  const group = (parent,x,y,z)=>put(parent,new T.Group(),x,y,z);
  const mesh = (parent,geo,mat,x,y,z)=>put(parent,new T.Mesh(geo,mat),x,y,z);
  const box = (parent,mat,w,h,d,x,y,z,r=.03)=>mesh(parent,cabinet(w,h,d,r),mat,x,y,z);
  const disc = (parent,mat,r,h,x,y,z)=>mesh(parent,new T.CylinderGeometry(r,r,h,r>1 ? 128:40),mat,x,y,z);
  function plane(parent,mat,w,h,x,y,z,flat=false) {
    const obj = mesh(parent,new T.PlaneGeometry(w,h),mat,x,y,z);
    if (flat) obj.rotation.x=-Math.PI/2;
    return obj;
  }
  const paint = (color,options)=>new T.MeshPhongMaterial({color,...options});
  const basic = options=>new T.MeshBasicMaterial(options);
  const black=paint(0x19181d), rubber=paint(0x0c0b10), grey=paint(0x38373b);
  const glint=paint(0xd1bc91,{shininess:65,specular:0xffffff});
  const studio = new T.CubeTexture(Array.from({length:6},(_,i)=>{
    const c=document.createElement('canvas');
    c.width=c.height=128;
    const ctx=c.getContext('2d');
    ctx.fillStyle=['#202230','#383743','#f5ede3','#312528','#575151','#25242c'][i];
    ctx.fillRect(0,0,128,128);
    ctx.fillStyle='#fffbec';
    ctx.fillRect(0,26,128,30);
    ctx.fillStyle='#0a0a13';
    ctx.fillRect(0,61,128,22);
    ctx.fillStyle='#d5efff';
    ctx.fillRect(24,0,12,128);
    return c;
  }));
  studio.colorSpace=T.SRGBColorSpace;
  studio.needsUpdate=true;
  const chrome=paint(0x777880,{specular:0xffffff,shininess:90,envMap:studio,combine:T.MixOperation,reflectivity:.76});
  const grain=painted(1024,512,(c,w,h)=>{
    const pixels=c.createImageData(w,h);
    for(let i=0;i<w*h;i++){
      const x=i%w,y=i/w|0;
      const t=y+6*Math.sin(x*.009+y*.03)+3*Math.cos(.017*x+.09*y)+.002*x;
      const a=6*Math.sin(t*.21)+4*Math.cos(t*.75)+5*Math.sin(t*1.83)
        +8*Math.sin(t*.052)+Math.random()*12-6;
      pixels.data.set([94+a,60+a*.77,46+a*.65,255],i*4);
    }
    c.putImageData(pixels,0,0);
  });
  const walnut=paint(0xfff9f4,{map:grain,specular:0x302525,shininess:19});
  const shade=basic({transparent:true,depthWrite:false,map:painted(256,256,(c,w,h)=>{
    const g=c.createRadialGradient(128,128,0,128,128,128);
    g.addColorStop(0,'#000d');g.addColorStop(.58,'#0009');g.addColorStop(1,'#0000');
    c.fillStyle=g;c.fillRect(0,0,w,h);
  })});
  const shadow=(p,w,d,x,y,z)=>plane(p,shade,w,d,x,y,z,true);
  const front=(p,mat,r,h,x,y,z)=>{
    const obj=disc(p,mat,r,h,x,y,z); obj.rotation.x=Math.PI/2; return obj;
  };
  const dj = mode==='dj';
  const aluminum=paint(0xa6a7ab,{shininess:54,specular:0x878792});
  const amber=paint(0xf15721), ivory=paint(0xe4ddca);
  const ink=basic({color:0x15141a});

  const labelMat=basic({color:0xffbb83});
  const led=basic({color:0xff9748});
  const woofers=[];
  function type(text,w,h,x,y,z,color='#efece5',flat=false){
    const map=painted(768,96,(c,W,H)=>{
      c.fillStyle=color;c.font='bold 78px Arial';c.textBaseline='middle';
      c.scale((W-6)/c.measureText(text).width,1);c.fillText(text,0,H*.54);
    });
    return plane(root,basic({map,transparent:true}),w,h,x,y,z,flat);
  }
  function ring(parent,mat,r,t,x,y,z){
    return mesh(parent,new T.TorusGeometry(r,t,8,72),mat,x,y,z);
  }
  function knob(x,y,z,r){
    front(root,black,r+.04,.05,x,y,z);
    front(root,chrome,r,.22,x,y,z+.12);
    front(root,aluminum,r*.94,.02,x,y,z+.24);
    box(root,ink,.028,r*.5,.014,x,y+r*.53,z+.26,.005);
  }
  function keys(x,y,z,count,spacing){
    for(let i=0;i<count;i++){
      const left=x+i*spacing;
      box(root,black,spacing*.99,.38,.12,left,y,z,.04);
      box(root,i===1?amber:aluminum,spacing*.87,.31,.16,left,y,z+.08,.035);
      if(i===1) plane(root,led,.16,.046,left,y,z+.166);
      else plane(root,ink,.11,.031,left,y,z+.166);
    }
  }
  function scale(x,y,z,w,h,light){
    const map=painted(1024,176,(c,W,H)=>{
      c.fillStyle=light?'#f2d394':'#14191b';c.fillRect(0,0,W,H);
      c.fillStyle=light?'#241911':'#ebeee7';c.font='bold 40px monospace';
      for(let i=0;i<=100;i++){
        c.fillRect(22+9.8*i,96,3,i%5?24:56);
        if(i%10===0)c.fillText(String(light?i-80:88+i/5),4+9.65*i,66);
      }
      c.fillStyle='#ff5526';c.fillRect(660,3,7,170);
    });
    plane(root,basic({map}),w,h,x,y,z);
  }
  const tapeDeck = mode==='reel' || mode==='cassette';
  if(tapeDeck){
    const reel=mode==='reel', wheels=[], meters=[];
    const width=reel?7.2:10.4, height=reel?6.28:4.15;
    shadow(root,width*1.52,4.6,0,0,0);
    for(const side of [-1,1]){
      box(root,rubber,1,.2,1.53,side*(width/2-.8),.12,0,.065);
      box(root,reel?walnut:black,.32,height,2.1,side*(width/2-.1),height/2+.18,0,.095);
    }
    box(root,black,width-.2,height,2,0,height/2+.18,0,.12);
    box(root,reel?aluminum:amber,width-.46,height-.13,.15,0,height/2+.18,1,.07);
    for(let i=0;i<18;i++)box(root,rubber,.085,.81,.028,(i-8.5)*.24,height-.79,-1.01,.012);
    type('meoWWave',1.84,.27,0,1.2,-1.013).rotation.y=Math.PI;
    if(reel){
      box(root,black,6.65,1.58,.15,0,1.09,1.13,.052);
      box(root,grey,1.95,.49,.5,0,2.53,1.3,.085);
      box(root,chrome,1.31,.218,.36,0,2.18,1.32,.035);
      type('M   W     /     R E E L',1.54,.15,0,2.54,1.56);
      for(const side of [-1,1]){
        const x=side*1.62;
        box(root,rubber,1.46,.63,.1,side*.8,1.37,1.245);
        scale(side*.8,1.37,1.303,1.34,.51,true);
        const needle=group(root,side*.8,1.132,1.318);
        box(needle,ink,.018,.45,.013,0,.225,0,.004);meters.push(needle);
        knob(side*2.52,1.07,1.22,.43);
        front(root,chrome,.195,.38,x,2.26,1.31);
        front(root,black,.13,.06,x,2.26,1.51);
        box(root,black,.09,.13,.47,side*1.12,2.43,1.31);
        box(root,black,1.645,.043,.115,side*.816,2.066,1.35);
      }
      keys(-1.22,.675,1.25,6,.49);
      front(root,led,.059,.03,3.04,1.58,1.24);
      plane(root,labelMat,.56,.56,0,3.42,1.09);
      type('meoWWave',1.02,.16,0,6.17,1.09,'#232227');
    }else{
      // Portable stereo with a raised handle and two recessed coaxial speakers.
      for(const side of [-1,1]){
        const x=side*3.23;
        box(root,black,.28,1.01,.46,x,4.7,0,.07);
        box(root,chrome,.38,.16,.52,x,4.35,0,.04);
        front(root,rubber,1.56,.14,x,2.245,1.135);
        ring(root,chrome,1.49,.044,x,2.245,1.216);
        ring(root,grey,1.23,.145,x,2.245,1.22);
        const cone=front(root,paint(0x282931,{emissive:0xc15226}),1.14,.11,x,2.245,1.21);
        woofers.push(cone);
        for(let i=0;i<8;i++)ring(root,black,.57+i*.07,.014,x,2.245,1.28);
        front(root,rubber,.58,.13,x,2.245,1.32);
        front(root,aluminum,.5,.1,x,2.245,1.41);
        ring(root,chrome,.49,.028,x,2.245,1.466);
        for(const y of [.57,3.94]) for(const dir of [-1,1])front(root,black,.054,.03,x+dir*1.47,y,1.09);
        disc(root,chrome,.26,.24,side*2.37,4.42,0);
        disc(root,black,.21,.03,side*2.37,4.56,0);
      }
      box(root,black,6.73,.315,.46,0,5.16,0,.125);
      box(root,grey,3.2,3.7,.21,0,2.25,1.17,.085);
      type('meoWWave   /   STEREO',2.52,.185,0,3.852,1.285);
      scale(0,3.38,1.29,2.94,.535,false);
      box(root,black,2.92,1.82,.15,0,2.033,1.3,.078);
      box(root,ivory,2.65,1.52,.065,0,2.033,1.41,.03);
      box(root,black,2.42,.82,.055,0,2.009,1.455,.026);
      plane(root,labelMat,.65,.65,0,2.009,1.501);
      plane(root,amber,2.55,.105,0,1.45,1.46);
      type('A     •     HIGH  BIAS     /     90',1.95,.138,0,2.596,1.46,'#141419');
      keys(-1.17,.767,1.32,6,.47);
      front(root,led,.043,.05,1.413,3.86,1.29);
    }
    for(const sign of [-1,1]){
      const x=sign*(reel?1.615:.817),y=reel?4.564:2.009,z=reel?1.19:1.494;
      const wheel=group(root,x,y,z);
      if(reel){
        front(root,grey,1.52,.065,x,y,z);
        const pack=front(root,paint(0x40241a),1.32,.21,x,y,z+.125);
        ring(wheel,chrome,1.47,.042,0,0,.261);
        ring(wheel,black,1.39,.068,0,0,.267);
        front(wheel,black,.71,.13,0,0,.28);
        for(let i=0;i<3;i++){
          const spoke=group(wheel,0,0,.275);
          spoke.rotation.z=i*TAU/3;
          box(spoke,black,.615,1.05,.118,0,.878,0,.055);
          box(spoke,aluminum,.028,.54,.016,-.20,1,.066,.007);
          front(spoke,glint,.049,.036,0,.568,.082);
        }
        ring(wheel,aluminum,.48,.022,0,0,.36);
        front(wheel,chrome,.348,.16,0,0,.39);
        front(wheel,grey,.247,.1,0,0,.48);
        box(wheel,black,.112,.376,.071,0,0,.552);
        const tape=box(root,black,.037,1,.13,0,0,z+.115,.011);
        wheels.push({wheel,pack,sign,tape});
      }else{
        front(wheel,ivory,.329,.074,0,0,.035);
        front(wheel,black,.239,.074,0,0,.09);
        for(let i=0;i<6;i++){
          const tooth=group(wheel,0,0,.13); tooth.rotation.z=i*TAU/6;
          box(tooth,ivory,.076,.125,.02,0,.208,0,.009);
        }
        wheels.push({wheel,sign});
      }
    }
    function animate(progress,turn,bass){
      for(const {wheel,pack,sign,tape} of wheels){
        const radius=Math.sqrt(.48+1.23*(sign<0?1-progress:progress));
        wheel.rotation.z+=turn*(reel?.57:1.15)/radius;
        if(pack){
          pack.scale.x=pack.scale.z=radius/1.32;
          const dx=sign*(radius-.185),dy=wheel.position.y-2.26;
          tape.position.set(wheel.position.x+sign*.185+dx/2,2.26+dy/2,wheel.position.z+.125);
          tape.rotation.z=-Math.atan2(dx,dy);tape.scale.y=Math.hypot(dx,dy);
        }
      }
      meters.forEach((meter,i)=>meter.rotation.z=.82-bass*1.54*(i?1:.91));
    }
    return {animate,labelMat,led,woofers,size:[width+.16,reel?6.52:5.4,3.15],pitch:.158,yaw:.29};
  }
  if(mode==='cd'){
    shadow(root,9.5,8,0,0,.2);
    const shell=paint(0xced5dd,{shininess:85});
    box(root,black,6.45,.52,6.62,0,.375,0,.238);
    box(root,shell,6.55,.59,6.66,0,.68,0,.25);
    box(root,chrome,6.48,.055,6.62,0,.482,0,.026);
    const platter=group(root,0,1,-.472);
    disc(platter,grey,2.77,.16,0,0,0);
    disc(platter,rubber,2.68,.041,0,.1,0);
    const record=group(platter,0,.166,0);
    disc(record,chrome,2.545,.066,0,0,0);
    const foil=painted(768,768,(c,w,h)=>{
      c.translate(w/2,h/2);
      const g=c.createConicGradient(.22,0,0);
      for(let i=0;i<=180;i++){
        const angle=i*TAU/180;
        g.addColorStop(i/180,'hsl('+i*6+', '+(24+65*Math.pow(Math.sin(angle*2),12))+'%, '+(76+13*Math.cos(angle*6)+9*Math.sin(angle*12))+'%)');
      }
      c.fillStyle=g;c.fillRect(-384,-384,w,h);
      for(let i=0;i<36;i++){c.beginPath();c.arc(0,0,305+2*i,0,TAU);c.strokeStyle='#ffffff45';c.stroke()}
    });
    const face=mesh(record,new T.CircleGeometry(2.54,128),basic({map:foil}),0,.037,0);
    face.rotation.x=-Math.PI/2;
    const label=mesh(record,new T.CircleGeometry(1.97,128),labelMat,0,.042,0);
    label.rotation.x=-Math.PI/2;
    disc(record,black,.49,.038,0,.055,0);
    disc(record,chrome,.425,.055,0,.085,0);
    disc(record,grey,.337,.098,0,.122,0);
    box(root,black,3.54,.065,.663,-1.145,.995,2.749,.032);
    type('meoWWave    /    CD-01',2.92,.291,-1.145,1.034,2.749,'#a9fff1',true);
    for(let i=0;i<4;i++){
      const x=.997+.563*i;
      disc(root,grey,.239,.094,x,1.007,2.735);
      disc(root,i===1?amber:chrome,.20,.044,x,1.07,2.735);
      type(['II','▶','I◀','▶I'][i],.198,.185,x,1.098,2.735,'#111215',true);
    }
    front(root,led,.064,.046,2.376,.733,3.339);
    for(let i=0;i<8;i++)box(root,rubber,.079,.173,.041,-2.564+i*.139,.72,3.325,.02);
    return {animate(progress,turn){record.rotation.y-=turn*1.52;face.rotation.z-=turn*1.27},
      labelMat,led,woofers,size:[6.65,1.5,6.8],pitch:.99,yaw:-.32};
  }



  shadow(root,9.4,6.6,0,0,.1);
  box(root,black,5.67,.24,4.27,0,.25,0,.11);
  box(root,dj?aluminum:walnut,6,1.02,4.6,0,.84,0,.16);
  box(root,black,5.99,.048,4.59,0,.49,0,.02);
  for(const x of [-2.42,2.42])for(const z of [-1.83,1.83])disc(root,rubber,.23,.22,x,.11,z);
  const brand=painted(512,96,c=>{
    c.fillStyle=dj?'#201e25':'#ffebcc';c.font='bold 72px Segoe UI';c.fillText('meoWWave',12,74);
  });
  plane(root,basic({map:brand,transparent:true}),1.47,.28,-1.92,.88,2.306);
  front(root,black,.28,.09,2.35,.90,2.32);
  front(root,chrome,.235,.2,2.35,.90,2.44);
  front(root,grey,.187,.016,2.35,.90,2.55);
  box(root,glint,.021,.10,.01,2.35,1.01,2.56,.004);
  front(root,led,.043,.045,1.78,.9,2.31);
  for(let i=0;i<3;i++)box(root,black,.24,.14,.08,.6+i*.32,.9,2.33,.034);

  if (!dj) {
  // The lid hinges on the back rail. Draw the acrylic after the opaque parts.
  for(const x of [-2.16,2.16])box(root,black,.62,.22,.33,x,1.43,-2.14,.055);
  const lid=group(root,0,1.44,-2.15);
  lid.rotation.x=-.36;
  const glass=paint(0xc8dafa,{transparent:true,opacity:.115,depthWrite:false,shininess:80,specular:0xaabbdd});
  const rim=basic({color:0xe9f3ff,opacity:.34,transparent:true,depthWrite:false});
  const lidPanel=box(lid,glass,5.94,4.47,.095,0,2.23,-.52,.045);
  lidPanel.renderOrder=1;
  const sheen=painted(256,256,(c,w,h)=>{
    const glow=c.createLinearGradient(0,0,w,h*.58);
    [[0,'#ffffff2c'],[.15,'#ffffff06'],[.4,'#ffffff00'],[.61,'#ffffff11'],
     [.62,'#ffffff04'],[1,'#ffffff00']].forEach(([p,color])=>glow.addColorStop(p,color));
    c.fillStyle=glow;c.fillRect(0,0,w,h);
  });
  const reflection=plane(lid,basic({map:sheen,transparent:true,depthWrite:false}),5.87,4.39,0,2.23,-.47);
  reflection.renderOrder=2;
  for(const x of [-2.94,2.94]) {
    box(lid,glass,.06,4.43,.93,x,2.23,-.02);
    box(lid,rim,.03,4.41,.03,x,2.23,.444,.014);
  }
  for(const y of [.04,4.43]) {
    box(lid,glass,5.9,.065,.93,0,y,-.02);
    box(lid,rim,5.89,.03,.03,0,y,.444,.014);
    box(lid,rim,5.89,.026,.026,0,y,-.566,.012);
  }

  const cloth=painted(256,256,(c,w,h)=>{
    c.fillStyle='#15151a';c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){
      c.fillStyle=(x+y)%8?'#494445':'#343239';c.fillRect(x,y,2,3);
    }
  });
  cloth.wrapS=cloth.wrapT=T.RepeatWrapping;
  cloth.repeat.set(1.3,2.3);
  const grille=paint(0xeeeeee,{map:cloth,transparent:true,opacity:.68});

  const cone=paint(0x28272f,{emissive:0xff9358});
  for(const sign of [-1,1]){
    const s=group(root,sign*4.44,0,-.8);
    s.rotation.y=-sign*.19;
    shadow(s,3.8,3.9,0,0,.05);
    box(s,walnut,1.91,3.35,2.02,0,1.76,0,.145);
    box(s,black,1.82,3.27,.12,0,1.76,1.006,.058);
    for(const [y,r] of [[1.21,.77],[2.67,.4]]) {
      front(s,rubber,r,.05,0,y,1.08);
      const driver=front(s,r>.5?cone:grey,r*.8,.04,0,y,1.116);
      if(r>.5)woofers.push(driver);
      front(s,black,r*.44,.027,0,y,1.15);
    }
    plane(s,grille,1.8,3.19,0,1.76,1.17);
    box(s,glint,.32,.068,.025,0,.35,1.179,.012);

  }

  } else {
    // Direct drive deck with a pitch fader and illuminated strobe ring.
    const top=1.36;
    type('DIRECT DRIVE   /   MW-12',1.30,.16,2.03,top,1.904,'#18191d',true);
    box(root,black,.36,.055,1.99,2.52,top,.52);
    for(let i=0;i<13;i++)box(root,ink,i%3?.085:.158,.019,.019,2.20,top,.14*i-.32,.007);
    box(root,chrome,.464,.154,.205,2.52,top+.085,.54,.035);
    box(root,black,.431,.012,.029,2.52,top+.171,.54,.005);
    for(let i=0;i<4;i++)disc(root,i===1?amber:black,.077,.068,1.70,top,.63+i*.23);
    disc(root,black,.247,.18,-2.457,top,-1.884);
    disc(root,chrome,.217,.138,-2.457,top+.125,-1.884);
    box(root,led,.22,.07,.08,-2.426,top+.144,-1.658,.02);
    type('33    45',.463,.175,-2.47,top,1.486,'#101014',true);
  }
  const deck=group(root,-.57,1.35,.02);
  shadow(deck,5.4,5.4,0,.008,0);
  disc(deck,black,2.12,.154,0,.095,0);
  disc(deck,chrome,2.12,.065,0,.18,0);
  disc(deck,rubber,2.095,.071,0,.25,0);
  const record=group(deck,0,.305,0);
  if(dj){
    const dots=painted(1024,64,(ctx,w,h)=>{
      ctx.fillStyle='#21232a';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#eff4ff';
      for(let y=8;y<h;y+=16) for(let x=6;x<w;x+=16){
        ctx.beginPath();ctx.arc(x+(y%32===8?4:0),y,5,0,TAU);ctx.fill();
      }
    });
    mesh(record,new T.CylinderGeometry(2.125,2.125,.176,128,1,true),basic({map:dots}),0,-.139,0);
  }
  disc(record,black,2.04,.04,0,0,0);
  // Concentric grooves and two anisotropic light bands. The highlights follow
  // the eye, not the label, so that the surface stays glossy while it spins.
  const grooves=painted(1024,1024,(c,w,h)=>{
    c.translate(w/2,h/2);
    c.fillStyle='#111016'; c.fillRect(-512,-512,1024,1024);
    for(let r=190;r<504;r+=1.75){
      c.beginPath();c.arc(0,0,r,0,TAU);
      c.lineWidth=.9;
      c.strokeStyle=(r%62<4)?'#040407':'rgba(107,107,130,'+(.18+Math.random()*.32)+')';
      c.stroke();
    }
    const g=c.createConicGradient(.54,0,0);
    for(let i=0;i<=128;i++) {
      const t=TAU*i/128;
      const alpha=.36*Math.pow(Math.sin(t),22)+.1*Math.pow(Math.sin(t-.36),90)+.07*Math.pow(Math.cos(t+.43),12);
      g.addColorStop(i/128,'rgba(221,227,255,'+alpha+')');
    }
    c.fillStyle=g;c.fillRect(-512,-512,1024,1024);
  });
  const vinyl=mesh(record,new T.CircleGeometry(2.035,128),basic({map:grooves}),0,.022,0);
  vinyl.rotation.x=-Math.PI/2;

  const label=mesh(record,new T.CircleGeometry(.73,96),labelMat,0,.029,0);
  label.rotation.x=-Math.PI/2;
  disc(record,glint,.755,.005,0,.025,0);
  disc(record,black,.112,.02,0,.036,0);
  disc(record,chrome,.055,.15,0,.109,0);
  disc(root,black,.21,.057,-2.57,1.395,1.89);
  disc(root,chrome,.17,.047,-2.57,1.44,1.89);

  const base=group(root,2.12,1.36,-1.37);
  disc(base,black,.49,.11,0,.06,0);
  disc(base,chrome,.396,.095,0,.16,0);
  disc(base,black,.33,.32,0,.34,0);
  disc(base,glint,.30,.043,0,.502,0);
  const pivot=group(base,0,.59,0);
  const arm=group(pivot,0,0,0);
  front(arm,chrome,.069,3.65,0,0,1.265);
  front(arm,black,.225,.39,0,0,-.4);
  front(arm,chrome,.235,.056,0,0,-.55);
  box(arm,black,.44,.255,.37,0,0,0,.06);
  disc(arm,chrome,.105,.05,0,.133,0);
  box(arm,black,.29,.15,.57,0,-.015,2.92,.047);
  box(arm,glint,.2,.11,.32,0,-.145,3.01,.028);
  box(arm,chrome,.036,.064,.035,0,-.23,3.04,.01);
  box(arm,chrome,.32,.038,.06,.265,.022,2.96,.018);
  const armShade=shadow(pivot,.45,4.6,.04,-.245,1.66);
  armShade.material=shade.clone();
  armShade.material.opacity=.65;
  return {record,vinyl,arm,pivot,led,labelMat,woofers,...(dj?{size:[6.1,2.35,5.25],pitch:.89,yaw:.41}:{})};
}

export function createPlayer(host, app, fail, mode) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.1,80);
  const model=buildDeck(scene,mode);
  const {record,vinyl,arm,pivot,led,labelMat,woofers,yaw:initialYaw=.43,pitch:initialPitch=.53}=model;
  scene.add(new T.HemisphereLight(0xfff3ef,0xe3cbde,1.56));
  function light(color,power,x,y,z) {
    const l=new T.DirectionalLight(color,power);
    l.position.set(x,y,z);scene.add(l);
  }
  light(0xffe6d4,2.25,-4,7,5);
  light(0xb9ceff,1.9,5,4,-5);
  light(0xfff3f0,1.0,3,1,6);

  const {state,audio}=app;
  const canvas=renderer.domElement;
  const events=new AbortController();
  const on=(obj,name,fn)=>obj.addEventListener(name,fn,{signal:events.signal});
  let alive=true,active=false,frame=0,last=0,prevId,prevArt,artVersion=0;
  let yaw=initialYaw,pitch=initialPitch,zoom=1,goalYaw=yaw,goalPitch=pitch,goalZoom=zoom;
  let width=0,height=0,drag=null,speed=0,changing=0,angle=-.12,lift=1;
  let imageReady=null;
  const bassBins=new Uint8Array(16);
  let bass=0;
  const corners=[];
  function bounds(x,y,z,w,h,d){
    for(const i of [-1,1])for(const j of [0,1])for(const k of [-1,1])
      corners.push(new T.Vector3(x+i*w/2,y+j*h,z+k*d/2));
  }
  if(model.size) bounds(0,0,0,...model.size);
  else {
  bounds(0,0,0,6,1.55,4.9);
  bounds(0,5.48,-3.76,6,.22,1.1);
  for(const s of [-1,1])bounds(s*4.44,0,-.8,2.26,3.55,2.4);
  }
  const projected=new T.Box3(),pt=new T.Vector3();
  function aim(){
    const aspect=width/height;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(23);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    projected.makeEmpty();
    for(const v of corners)projected.expandByPoint(pt.copy(v).applyMatrix4(camera.matrixWorldInverse));
    const {min,max}=projected;
    const half=Math.max(max.y-min.y,(max.x-min.x)/aspect)*.524/zoom;
    const x=(min.x+max.x)/2, y=(min.y+max.y)/2;
    camera.left=x-half*aspect; camera.right=x+half*aspect;
    camera.top=y+half; camera.bottom=y-half;
    camera.updateProjectionMatrix();
  }
  function wake(){
    if(active && !frame && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!active || document.hidden || !host.clientWidth || !host.clientHeight)return;
    const low=state.settings.lowSpecMode;
    if(last && now-last<(low?31:14)){wake();return}
    const dt=last?Math.min(.1,(now-last)/1000):1/60;
    last=now;
    if(width!==host.clientWidth || height!==host.clientHeight){
      width=host.clientWidth;height=host.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,low?1:1.75));
      renderer.setSize(width,height,false);
    }
    const smooth=state.settings.animations!==false && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const approach=(v,t,k)=>!smooth||Math.abs(v-t)<.0008?t:damp(v,t,k,dt);
    yaw=approach(yaw,goalYaw,drag?32:10);
    pitch=approach(pitch,goalPitch,drag?32:10);
    zoom=approach(zoom,goalZoom,13);
    aim();
    const playing=Boolean(state.current && !audio.paused && !audio.ended && audio.readyState>=2);
    const duration=audio.duration || state.current?.duration/1000;
    const progress=duration>0?clamp(audio.currentTime/duration,0,1):0;
    changing=smooth?Math.max(0,changing-dt*1.35):0;
    const rpm=playing?100/3*(audio.playbackRate || 1):0;
    speed=approach(speed,changing>.42?0:rpm,playing?6:5);
    const turn=speed*dt*TAU/60;
    if(record){
      record.rotation.y=(record.rotation.y-turn)%TAU;
      record.position.y=.305+.083*Math.sin(Math.PI*changing)**2;
    vinyl.rotation.z=yaw-record.rotation.y;
    }
    // Lift before moving the cartridge. Keep the needle over the selected groove.
    const elevated=!playing || changing>.15;
    lift=approach(lift,elevated?1:0,10);
    const groove=1.96-1.12*progress;
    const targetAngle=changing>.35 || !state.current ? -.1 : -1.094+2*Math.asin(groove/6.07);
    angle=approach(angle,targetAngle,9);
    if(pivot){
      pivot.rotation.y=angle;
      arm.rotation.x=-lift*.096;
    }
    led.color.set(playing?0xffb648:0x552c17);
    if(imageReady && changing<.55){
      labelMat.map?.dispose();
      labelMat.map=imageReady;imageReady=null;
      labelMat.color.set(0xffffff);labelMat.needsUpdate=true;
    }
    // Reuse the player's analyser. Do not reconnect or modify the audio graph.
    let level=0;
    const graph=state.audioGraph;
    if(playing && graph?.analyser && smooth && !low && state.settings.showWave){
      graph.analyser.getByteFrequencyData(bassBins);
      const hz=graph.context.sampleRate/graph.analyser.fftSize;
      for(let i=1;i<bassBins.length && i*hz<155;i++){
        if(i*hz>32)level=Math.max(level,bassBins[i]/255);
      }
    }
    bass=approach(bass,level**3,level>bass?24:9);
    for(const cone of woofers){
      cone.scale.x=cone.scale.z=1+bass*.065;
      cone.material.emissiveIntensity=bass*.32;
    }
    model.animate?.(progress,turn,bass);
    renderer.render(scene,camera);
    if(playing || bass || speed || changing || (pivot && (lift!==(elevated?1:0) || angle!==targetAngle)) ||
       yaw!==goalYaw || pitch!==goalPitch || zoom!==goalZoom)wake();
  }

  async function loadArt(cover) {
    const version=++artVersion;
    imageReady?.dispose(); imageReady=null;
    let img=new Image();
    try {
      const url=cover && (cover.startsWith('data:image/')?cover:(await app.api.fetchImageDataUrl(cover))?.dataUrl);
      if(!url)throw Error('Missing artwork');
      img.src=url; await img.decode();
    } catch {
      img=new Image();img.src=new URL('../logo.png',import.meta.url).href;
      try{await img.decode()}catch{img=null}
    }
    if(!alive || version!==artVersion)return;
    imageReady=painted(512,512,(c,w,h)=>{
      c.fillStyle='#be6749';c.fillRect(0,0,w,h);
      if(!img)return;
      if(img.src.startsWith('data:image/svg+xml')) {
        c.drawImage(img,0,0,w,h);
        return;
      }
      const side=Math.min(img.naturalWidth,img.naturalHeight);
      c.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,w,h);
    });
    wake();
  }
  function sync(open){
    if(!alive)return;
    if(!open){
      active=false;cancelAnimationFrame(frame);frame=0;last=0;drag=null;
      return;
    }
    const track=state.current;
    const id=track?.id ?? track?.localPath ?? track?.title;
    if(active && prevId!==id)changing=1;
    if(prevArt!== (track?.cover || '')){
      prevArt=track?.cover || '';
      labelMat.map?.dispose();labelMat.map=null;labelMat.needsUpdate=true;
      labelMat.color.set(0xc87851);
      loadArt(prevArt);
    }
    prevId=id;active=true;wake();
  }
  function reset(){
    goalYaw=initialYaw+Math.round((yaw-initialYaw)/TAU)*TAU;goalPitch=initialPitch;goalZoom=1;wake();
  }
  function orbit(dx,dy,scale=1){
    goalYaw+=dx; goalPitch=clamp(goalPitch+dy,.06,1.48);
    goalZoom=clamp(goalZoom*scale,.63,2.8);
    wake();
  }
  on(host,'pointerdown',e=>{
    if(!e.isPrimary || e.button!==0)return;
    host.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  on(host,'pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    orbit((drag.x-e.clientX)*.009,(e.clientY-drag.y)*.007);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  on(host,'lostpointercapture',()=>{drag=null});
  on(host,'dblclick',reset);
  on(host,'wheel',e=>{
    e.preventDefault();e.stopPropagation();
    orbit(0,0,Math.exp(-clamp(e.deltaY,-150,150)*.00145));
  });
  on(host,'keydown',e=>{
    const moves={ArrowLeft:[.16,0],ArrowRight:[-.16,0],ArrowUp:[0,.12],ArrowDown:[0,-.12],
      '+':[0,0,1.12],'=':[0,0,1.12],'-':[0,0,1/1.12]};
    if(!Object.hasOwn(moves,e.key) && e.key!=='Home')return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='Home')reset();else orbit(...moves[e.key]);
  });
  on(canvas,'webglcontextlost',()=>{if(alive)fail()});
  on(document,'visibilitychange',wake);
  for(const el of app.audioEls)for(const type of ['play','playing','pause','seeked','canplay','ended','ratechange'])on(el,type,wake);
  const observer=new ResizeObserver(wake);
  observer.observe(host);
  host.append(canvas);
  function destroy(){
    sync(false);alive=false;events.abort();observer.disconnect();
    const assets=new Set();
    scene.traverse(obj=>{
      if(!obj.isMesh)return;
      assets.add(obj.geometry);assets.add(obj.material);
      assets.add(obj.material.map);assets.add(obj.material.envMap);
    });
    assets.add(imageReady);
    for(const asset of assets)asset?.dispose();
    renderer.dispose();renderer.forceContextLoss();canvas.remove();
  }
  return {sync,reset,destroy};
}
