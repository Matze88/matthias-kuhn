import sharp from 'sharp';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync } from 'fflate';

const tmp=process.argv[2];
const data=JSON.parse(await readFile(join(tmp,'sources.json'),'utf8'));
await mkdir('media',{recursive:true});
const queue=Object.keys(data);
async function convert() {
  while(queue.length){
    const id=queue.shift();
    const photo=sharp(join(tmp,id)).autoOrient();
    for(const [suffix,limit,quality] of [['',1620,81],['-s',540,76]]){
      const output=await photo.clone().resize({width:limit,height:limit,fit:'inside',withoutEnlargement:true})
        .webp({quality,effort:3}).toFile(join(tmp,id+suffix+'.webp'));
      if(suffix) data[id].small=output.width;
      else Object.assign(data[id],{width:output.width,height:output.height});
    }
  }
}
await Promise.all([convert(),convert(),convert()]);
await writeFile(join(tmp,'photos.json'),JSON.stringify(data,null,2));

