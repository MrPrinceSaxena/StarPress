// Public catalog fields only; no customer/order data or writes.
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const {PrismaClient}=require('@prisma/client');const db=new PrismaClient({log:[]});
(async()=>{const products=await db.product.findMany({select:{id:true,name:true,slug:true,status:true,basePrice:true,category:{select:{slug:true}},_count:{select:{images:true}}}});console.log(JSON.stringify(products,null,2));})().catch(()=>{console.error('Catalog inventory unavailable');process.exitCode=1;}).finally(()=>db.$disconnect());
