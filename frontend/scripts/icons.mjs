// Generate real PNG manifest icons without an image dependency.
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
const dir = new URL('../public/', import.meta.url)
mkdirSync(dir, {recursive:true})
function crc(b){let c=0xffffffff;for(const x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function chunk(type,data){const tag=Buffer.from(type), len=Buffer.alloc(4), sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([tag,data])));return Buffer.concat([len,tag,data,sum])}
function icon(n,name){const raw=Buffer.alloc(n*(1+3*n));for(let y=0;y<n;y++)for(let x=0;x<n;x++){let u=(x+.5)/n*512,v=(y+.5)/n*512;let c=[32,107,87];const rect=(a,b,w,h)=>u>=a&&u<=a+w&&v>=b&&v<=b+h;
if(rect(112,138,288,236)&&!rect(130,156,252,200))c=[255,255,255];
if(rect(156,193,118,16)||rect(156,244,88,16)||rect(156,295,148,16))c=[255,255,255];
if(rect(335,179,12,82)||rect(300,214,82,12))c=[209,242,165];const i=y*(1+3*n)+1+3*x;raw.set(c,i)}
const header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=2;
writeFileSync(new URL(name,dir),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))}
icon(192,'icon-192.png');icon(512,'icon-512.png');icon(180,'apple-touch-icon.png')
