// Attach original mockups only to the named inactive drafts; no existing asset deletion.
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const fs=require('node:fs'),crypto=require('node:crypto');const {PrismaClient}=require('@prisma/client');const db=new PrismaClient({log:[]});
const path=require('node:path');
const entries=require(path.resolve(process.argv[2] || 'docs/catalog/image-manifest-2026-12-11.json'));
const resultPath=process.argv[3] || 'docs/catalog/image-upload-results-2026-12-11.json';
const origin=process.env.NEXT_PUBLIC_SUPABASE_URL;
const headers={apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`};
(async()=>{
 const results=[];
 for(const entry of entries){
  const product=await db.product.findUnique({where:{slug:entry.slug}});
  if(!product||product.status!=='draft'||product.isActive)throw new Error('Expected inactive draft');
  const bytes=fs.readFileSync(entry.file);if(bytes.length>5242880)throw new Error('Image too large');
  const hash=crypto.createHash('sha256').update(bytes).digest('hex');
  const key=`product-images/products/${product.id}/${hash.slice(0,20)}.png`;
  const url=`${origin}/storage/v1/object/public/product-images/${key}`;
  const existing=await fetch(url,{signal:AbortSignal.timeout(20000)});
  if(!existing.ok){
   const uploaded=await fetch(`${origin}/storage/v1/object/product-images/${key}`,{method:'POST',headers:{...headers,'Content-Type':'image/png','x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(30000)});
   if(!uploaded.ok)throw new Error('Storage upload failed');
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Retrieval failed');
  const fetched=Buffer.from(await response.arrayBuffer());
  if(crypto.createHash('sha256').update(fetched).digest('hex')!==hash)throw new Error('Retrieved image checksum differs');
  await db.$transaction(async tx=>{
   const current=await tx.product.findUnique({where:{id:product.id},include:{images:true}});
   if(current.status!=='draft'||current.isActive)throw new Error('Draft changed');
   if(!current.images.some(image=>image.url===url))await tx.productImage.create({data:{productId:product.id,url,altText:entry.altText,title:'Original illustrative mockup — not a production sample',fileSize:bytes.length,isPrimary:current.images.length===0,position:current.images.length}});
  });
  const image=await db.productImage.findFirst({where:{productId:product.id,url},select:{id:true,url:true,isPrimary:true}});
  if(!image)throw new Error('Readback failed');
  results.push({slug:entry.slug,key,sha256:hash,bytes:bytes.length,image,verified:true});
 }
 fs.writeFileSync(resultPath,JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results.map(r=>({slug:r.slug,verified:r.verified,bytes:r.bytes})),null,2));
})().catch(()=>{console.error('Image attachment stopped; inspect draft/storage state before retry. Content-addressed files may remain for safe retry.');process.exitCode=1;}).finally(()=>db.$disconnect());
