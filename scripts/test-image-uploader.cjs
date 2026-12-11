const assert=require('node:assert/strict');
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node',jsx:'react'}});
const React=require('react');
const cleanups=[];React.useEffect=fn=>{cleanups.push(fn());};
React.useState=initial=>[initial,()=>{}];React.useRef=initial=>({current:initial});React.useCallback=fn=>fn;
let calls=0, changed;
global.fetch=()=>{calls++;throw new Error('Draft removal must not call server');};
const Component=require('../src/components/admin/ui/ImageUploader.tsx').default;
const images=[{id:'a',url:'https://example.test/a.png',isPrimary:true,position:0,altText:'A'},{id:'b',url:'https://example.test/b.png',isPrimary:false,position:1,altText:'B'}];
const tree=Component({images,onChange:value=>{changed=value;}});
const buttons=[];
function visit(node){if(Array.isArray(node)){node.forEach(visit);return;}if(!node||typeof node!=='object')return;if(node.type==='button')buttons.push(node);visit(node.props?.children);}
visit(tree);
buttons.find(button=>button.props.title==='Remove image').props.onClick();
assert.equal(calls,0);assert.equal(images.length,2);assert.equal(changed.length,1);assert.equal(changed[0].id,'b');assert.equal(changed[0].isPrimary,true);assert.equal(changed[0].position,0);
assert.ok(buttons.every(button=>button.props.type==='button'));
console.log('PASS: removal remains draft-only, preserves original list, reassigns primary and never submits parent form');
(async()=>{
 const pending=[];const changes=[];
 global.fetch=()=>new Promise(resolve=>pending.push(resolve));
 let input;const actions=[];
 const concurrent=Component({images,onChange:value=>changes.push(value),maxImages:4});
 function scan(node){if(Array.isArray(node)){node.forEach(scan);return;}if(!node||typeof node!=='object')return;if(node.type==='input')input=node;if(node.type==='button')actions.push(node);scan(node.props?.children);}
 scan(concurrent);
 function file(name){const value=new Blob(['image'],{type:'image/png'});value.name=name;return value;}
 input.props.onChange({target:{files:[file('first.png')]}});
 input.props.onChange({target:{files:[file('second.png')]}});
 input.props.onChange({target:{files:[file('excess.png')]}});
 assert.equal(pending.length,2,'pending uploads reserve remaining capacity');
 actions.find(button=>button.props.title==='Remove image').props.onClick();
 const complete=(resolve,url)=>resolve({ok:true,json:async()=>({results:[{success:true,url,path:'test'}]})});
 complete(pending[1],'https://example.test/second.png');
 await new Promise(resolve=>setImmediate(resolve));
 complete(pending[0],'https://example.test/first.png');
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(changes.at(-1).map(image=>image.url),['https://example.test/b.png','https://example.test/second.png','https://example.test/first.png']);
 assert.deepEqual(changes.at(-1).map(image=>image.position),[0,1,2]);
 let closedChanges=0;let lateResolve,signal;
 global.fetch=(_url,options)=>{signal=options.signal;return new Promise(resolve=>{lateResolve=resolve;});};
 const closed=Component({images:[],onChange:()=>closedChanges++});scan(closed);
 input.props.onChange({target:{files:[file('late.png')]}});
 cleanups.at(-1)();assert.ok(signal.aborted);
 complete(lateResolve,'https://example.test/late.png');await new Promise(resolve=>setImmediate(resolve));assert.equal(closedChanges,0);
 console.log('PASS: closed uploader aborts request and ignores late response');
 console.log('PASS: out-of-order upload batches preserve removals and enforce pending capacity');
})().catch(error=>{console.error(error);process.exitCode=1;});
