const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}});
const resolve = Module._resolveFilename;
Module._resolveFilename = function(request,...args) { return resolve.call(this,request.startsWith('@/') ? path.join(process.cwd(),'src',request.slice(2)) : request,...args); };
function stub(file,exports) { const id=require.resolve(file); require.cache[id]={id,filename:id,loaded:true,exports}; }
process.env.NEXT_PUBLIC_SUPABASE_URL='https://owned.test';
let writes=0, deletes=0, storageSuccess=false, failDb=false;
const key='product-images/products/test/image.png';
const imageUrl='https://owned.test/storage/v1/object/public/product-images/'+key;
stub('../src/lib/admin/auth-check.ts',{verifyAdminAccess:async()=>({authorized:true})});
stub('../src/lib/db.ts',{db:{$transaction:async fn=>{if(failDb) throw new Error('expected database failure');return fn({productImage:{deleteMany:async input=>{assert.deepEqual(input.where.url,{in:[imageUrl]});writes++;}},category:{updateMany:async()=>{writes++;}}});},productImage:{deleteMany:async()=>{writes++;}},category:{updateMany:async()=>{writes++;}}}});
stub('../src/lib/supabase/storage.ts',{BUCKETS:{PRODUCT_IMAGES:'product-images'},ALLOWED_STORAGE_PREFIXES:['product-images/'],extractPathFromUrl:url=>url===imageUrl?key:null,deleteFiles:async()=>{deletes++;return storageSuccess;}});
const {DELETE}=require('../src/app/api/admin/upload/route.ts');
(async()=>{
 const response=await DELETE({json:async()=>({path:'product-images/products/test/image.png',url:imageUrl})});
 assert.equal(response.status,503); assert.equal(writes,0);
 assert.equal((await DELETE({json:async()=>({path:key,url:'https://foreign.test/image.png'})})).status,400);assert.equal(deletes,1);
 storageSuccess=true;failDb=true;assert.equal((await DELETE({json:async()=>({path:key})})).status,500);
 failDb=false;assert.equal((await DELETE({json:async()=>({path:key})})).status,200);assert.equal(writes,2);
 console.log('PASS: failed storage deletion preserves all database references');
})().catch(error=>{console.error(error);process.exitCode=1;});
