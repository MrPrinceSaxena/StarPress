// Explicitly authorized provisional competitor prices; never publishes products.
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client');const db=new PrismaClient({log:[]});
const path=require('node:path');
const input=require(path.resolve(process.argv[2] || 'docs/catalog/expansion-2026-12-11.json'));
(async()=>{
 const result=await db.$transaction(async tx=>{
  const saved=[];
  for(const entry of input.products){
   const {categorySlug='stationery',...product}=entry;
   const category=await tx.category.findUnique({where:{slug:categorySlug}});
   if(!category)throw new Error('Existing category required');
   const existing=await tx.product.findUnique({where:{slug:product.slug}});
   if(existing){saved.push({slug:product.slug,result:'existing-skipped'});continue;}
   await tx.product.create({data:{...product,categoryId:category.id,status:'draft',isActive:false,isFeatured:false,trackInventory:false,stockQuantity:0,metaTitle:product.name+' | StarPress',metaDescription:product.shortDescription}});
   saved.push({slug:product.slug,result:'draft-created'});
  }
  return saved;
 });
 const verified=await db.product.findMany({where:{slug:{in:input.products.map(p=>p.slug)}},select:{slug:true,status:true,isActive:true,basePrice:true,category:{select:{slug:true}},_count:{select:{images:true}}}});
 console.log(JSON.stringify({result,verified},null,2));
})().catch(()=>{console.error('Draft import failed; inspect database state before retry. No secrets logged.');process.exitCode=1;}).finally(()=>db.$disconnect());
