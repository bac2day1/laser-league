// Compose the three transparent Blender camera passes into a printable equipment atlas.
import sharp from 'sharp';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';

const here=path.dirname(fileURLToPath(import.meta.url)),out=path.resolve(here,'../../../assets/council-heroes/astra');
const {heroes}=JSON.parse(readFileSync(path.join(out,'manifest.json')));
const poses=JSON.parse(readFileSync(path.join(here,'pose-samples.json')));
const W=2864,H=1797,L=32,C=400;
const fonts=`font-family="Bahnschrift,Segoe UI,Arial,sans-serif"`;
const mono=`font-family="Consolas,monospace"`;
const text=(x,y,s,size,col,weight=500,extra='')=>`<text x="${x}" y="${y}" fill="${col}" font-size="${size}" font-weight="${weight}" ${extra||fonts}>${s}</text>`;
const rect=(x,y,w,h,fill,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const pathD=(d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`;
const rest=238,faces=751,motion=1210;
const blue='#9DB3CD',paper='#F2F6FC',dim='#667D98';
let s=rect(0,0,W,H,'#0E1829');
s+=pathD('M0 0 H2864 V120 H0 Z','#17273C');
s+=pathD('M0 0 H780 L662 120 H0 Z','#1C3048');
for(let i=0;i<8;i++)s+=pathD(`M${2172+i*14} 21h6l-12 20h-6Z`,i<5?'#5DAAC3':'#314961');
s+=text(48,38,'A S T R A    /    A T H L E T I C   D I V I S I O N',18,'#70E8F0',700);
s+=text(45,99,'LASER LEAGUE',65,paper,750);
s+=text(646,70,'DISC ARENA',33,paper,700)+text(648,99,'CHARACTER FIELD ATLAS     /     SERIES 01',20,blue,500,mono);
s+=text(2799,66,'ROSTER  //  07',37,paper,700,`${fonts} text-anchor="end"`);
s+=text(2799,97,'RIG_MEDIUM     •     23 JOINTS     •     49 CLIPS',18,blue,500,`${mono} text-anchor="end"`);
function rail(y,num,title,aside){
  return rect(L,y+9,27,5,'#57E5EC')+text(L+43,y+19,num+'   /   '+title,23,paper,680)+
    text(W-L,y+18,aside,17,blue,500,`${mono} text-anchor="end"`);
}
s+=rail(139,'01','STARTING LINEUP','FRONT ELEVATION   /   NATIVE BIND');
s+=rail(708,'02','VISOR CAM','HEAD STUDIES   /   FACETED OPTICS &amp; HEADGEAR');
s+=rail(1167,'03','ON THE COURT','LIVE SAMPLES   /   SHARED KAYKIT ANIMATION BANK');
for(let i=0;i<7;i++){
  const {name,role,accent,id}=heroes[i],x=L+C*i,mid=x+C/2,code='0'+(i+1);
  const box=(y,h)=>rect(x+3,y,C-6,h,'url(#card)')+rect(x+3,y,C-6,h,accent,'opacity=".040"');
  s+=box(178,516)+rect(x+3,178,C-6,5,accent);
  // Deliberately subdued behind the face and costume; the staging grid stays below the feet.
  s+=`<circle cx="${mid}" cy="${rest+159}" r="126" fill="none" stroke="${accent}" stroke-opacity=".14" stroke-width="2"/>`;
  s+=pathD(`M${x+4} 649h392v44h-392z`,'#2C3E55');
  for(let j=0;j<=4;j++)s+=pathD(`M${x+10+j*96} 693l${(2-j)*15} -44`,'none','stroke="#5A718C" stroke-opacity=".36"');
  s+=pathD(`M${x+4} 672h392`,'none','stroke="#5A718C" stroke-opacity=".4"');
  s+=`<ellipse cx="${mid}" cy="674" rx="76" ry="12" fill="url(#shadow)"/>`;
  s+=text(x+17,221,code,24,accent,650,mono)+text(x+69,222,name.toUpperCase(),35,paper,700);
  s+=text(x+19,250,role.toUpperCase(),16,blue,550,mono);
  s+=rect(x+3,faces,C-6,395,'url(#portrait)')+rect(x+3,faces,C-6,395,accent,'opacity=".085"');
  for(let j=0;j<5;j++)s+=pathD(`M${x+15} ${faces+54+j*61}h${j===2?18:9}`,'none',`stroke="${accent}" stroke-opacity=".54" stroke-width="2"`);
  s+=pathD(`M${x+14} ${faces+25}v-12h25 M${x+C-16} ${faces+370}v12h-25`,'none',`stroke="${accent}" stroke-width="2"`);
  s+=text(x+25,faces+44,'CAM.'+code,14,blue,500,mono);
  s+=box(motion,508);
  s+=pathD(`M${x+3} ${motion+292}l394 -196v58l-394 197z`,accent,'opacity=".055"');
  s+=`<ellipse cx="${mid}" cy="${motion+487}" rx="84" ry="12" fill="url(#shadow)"/>`;
  s+=rect(x+3,motion+508,C-6,42,'#203148')+rect(x+3,motion+508,6,42,accent);
  let clip=poses[id].clip.replaceAll('_',' ').replace('Melee Unarmed','Unarmed').replace('Ranged Magic','Magic');
  s+=text(x+18,motion+536,clip.toUpperCase(),19,paper,660);
  s+=text(x+C-18,motion+536,Math.round(poses[id].phase*100)+'%',16,accent,500,`${mono} text-anchor="end"`);
}
s+=text(L,H-10,'ASTRA    /    COMPETITION EQUIPMENT SYSTEMS',15,dim,500,mono);
s+=text(W-L,H-10,'LL   /   TECHNICAL ART     —     PLATE 001',15,dim,500,`${mono} text-anchor="end"`);
const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
<linearGradient id="card" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#394D67"/><stop offset="1" stop-color="#293B54"/></linearGradient>
<radialGradient id="portrait"><stop stop-color="#5A6F89"/><stop offset="1" stop-color="#30435D"/></radialGradient>
<radialGradient id="shadow"><stop stop-color="#0C1628" stop-opacity=".85"/><stop offset="1" stop-color="#0C1628" stop-opacity="0"/></radialGradient></defs>${s}</svg>`);
const layers=[];
const tints=heroes.map(h=>h.accent.slice(1).match(/../g).map(s=>parseInt(s,16)));
for(const [p,top] of [['rest',rest],['faces',faces],['motion',motion]]) {
  layers.push({input:path.join(here,p+'.png'),left:L,top});
  const file=readdirSync(here).find(s=>s.startsWith('aov-'+p)&&s.endsWith('.png'));
  if(!file)throw new Error(`Missing Blender emission pass: ${p}`);
  const {data,info:{width,height}}=await sharp(path.join(here,file)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const mono=Buffer.alloc(width*height);
  for(let i=0;i<mono.length;i++)mono[i]=Math.round(Math.max(...data.subarray(i*4,i*4+3))*data[i*4+3]/255);
  const bloom=async (radius,strength)=>{
    const mask=await sharp(mono,{raw:{width,height,channels:1}}).blur(radius).greyscale().raw().toBuffer();
    const rgba=Buffer.alloc(width*height*4);
    for(let i=0;i<mask.length;i++){
      const tint=tints[Math.floor(i%width/C)];
      const k=i*4;
      rgba[k]=tint[0];rgba[k+1]=tint[1];rgba[k+2]=tint[2];rgba[k+3]=Math.min(255,mask[i]*strength);
    }
    layers.push({input:await sharp(rgba,{raw:{width,height,channels:4}}).png().toBuffer(),left:L,top,blend:'screen'});
  };
  await bloom(6.7,.53);
  await bloom(2.1,.37);
}
await sharp(svg).composite(layers).png().toFile(path.join(out,'preview.png'));
