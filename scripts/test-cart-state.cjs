const assert=require('node:assert/strict');
const Module=require('node:module'),path=require('node:path');
const resolve=Module._resolveFilename;Module._resolveFilename=function(name,...args){return resolve.call(this,name.startsWith('@/')?path.join(process.cwd(),'src',name.slice(2)):name,...args);};
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node',jsx:'react'}});
const React=require('react');let state=[],slot=0;
React.useState=initial=>{const index=slot++;if(!(index in state))state[index]=initial;return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];};React.useEffect=()=>{};
const {CartProvider}=require('../src/context/CartContext.tsx');
const render=()=>{slot=0;return CartProvider({children:null}).props.value;};
const config={version:1,revision:1,quantity:{unit:'piece',piecesPerUnit:1,minimum:2,maximum:10,step:2},unitPricePaise:10000,options:[],addOns:[{id:'setup',label:'Setup',pricePaise:5000,charge:'per_order'}],fields:[],artwork:{mode:'none',instructions:''}};
const item={id:'test',name:'Test',imageSrc:'',href:'/shop/test',quantity:2,price:125,stockQuantity:10,specs:{configuration:config,configurationSelection:{revision:1,selections:{},addOnIds:['setup'],fields:{}}}};
state=[[{...item,stockQuantity:0}],true];render().updateQuantity('test',4);assert.equal(render().items[0].quantity,2);
state=[[item],true];render().updateQuantity('test',4);assert.equal(render().subtotal,450);assert.equal(render().items[0].price,112.5);
render().updateQuantity('test',3);assert.equal(render().items[0].quantity,4);
render().updateQuantity('test',2);assert.equal(render().subtotal,250);
state=[[{...item,stockQuantity:5}],true];render().updateQuantity('test',6);assert.equal(render().items[0].quantity,2);
state=[[{...item,specs:{...item.specs,configurationSelection:{...item.specs.configurationSelection,revision:2}}}],true];render().updateQuantity('test',4);assert.equal(render().items[0].quantity,2,'stale selection must not reprice');
state=[[],true];render().addItem({...item,stockQuantity:0},2);assert.equal(render().items.length,0,'zero stock cannot be added');
console.log('PASS: provider state zero stock, configured repricing, fixed fees, invalid steps, stock limits, stale revisions and zero-stock insertion');

state=[[item],true];render().addItem(item,2);assert.equal(render().items[0].quantity,4);assert.equal(render().subtotal,450,'setup fee charged once after merge');
render().addItem(item,8);assert.equal(render().items[0].quantity,4,'maximum enforced on merged quantity');
state=[[{...item,stockQuantity:3}],true];render().addItem({...item,stockQuantity:3},2);assert.equal(render().items[0].quantity,2,'stock enforced on merge');
state=[[],true];render().addItem({...item,price:1},2);assert.equal(render().subtotal,250,'new configured item repriced');
state=[[],true];render().addItem(item,3);assert.equal(render().items.length,0,'invalid initial step rejected');
console.log('PASS: repeated add fees, limits, stock and initial configured pricing');

for (const price of [-1, NaN, Infinity]) { state=[[],true]; render().addItem({...item,specs:undefined,price},2); assert.equal(render().items.length,0); }
console.log('PASS: malformed legacy prices rejected on insertion');
