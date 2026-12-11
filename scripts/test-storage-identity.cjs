const assert = require('node:assert/strict');
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}});
process.env.NEXT_PUBLIC_SUPABASE_URL='https://owned.supabase.co';
const id=require.resolve('../src/lib/supabase/admin.ts');
let removed=[];
require.cache[id]={id,filename:id,loaded:true,exports:{getAdminClient:()=>({storage:{from:()=>({remove:async paths=>{removed.push(...paths);return {error:null};}})}})}};
const {extractPathFromUrl,deleteStorageImage}=require('../src/lib/supabase/storage.ts');
const base='https://owned.supabase.co/storage/v1/object/public/product-images/';
(async()=>{
 assert.equal(extractPathFromUrl(base+'product-images/products/a.png'),'product-images/products/a.png');
 for(const url of [base.replace('owned','foreign')+'a.png',base.replace('/product-images/','/category-images/')+'a.png',base+'a.png?x=1',base+'%252e%252e/a.png']) assert.equal(extractPathFromUrl(url),null);
 assert.equal(await deleteStorageImage(base+'product-images/products/a.png'),true);
 assert.deepEqual(removed,['product-images/products/a.png']);
 assert.equal(await deleteStorageImage('https://foreign.test/product-images/a.png'),false);
 assert.equal(await deleteStorageImage('../a.png'),false);
 assert.equal(removed.length,1);
 console.log('PASS: owned origin, bucket, encoded path validation and single exact deletion');
})().catch(error=>{console.error(error);process.exitCode=1;});
