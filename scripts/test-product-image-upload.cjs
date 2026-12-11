// Offline route tests: no service credentials, network or local catalog writes.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });
const resolve = Module._resolveFilename;
Module._resolveFilename = function(request, ...args) { return resolve.call(this, request.startsWith('@/') ? path.join(process.cwd(), 'src', request.slice(2)) : request, ...args); };
function stub(file, exports) { const id = require.resolve(file); require.cache[id] = { id, filename: id, loaded: true, exports }; }
global.fetch = async () => { throw new Error('Unexpected network access'); };
let authorized, rows, uploads, deleted, failUpload, failWrite, failRead, exists, invalidated;
const database = {
  product: { findUnique: async () => exists ? { id: 'product' } : null },
  productImage: {
    findMany: async () => { if (failRead) throw new Error('offline'); return rows; },
    findFirst: async () => rows.at(-1),
    updateMany: async () => { rows = rows.map(row => ({ ...row, isPrimary: false })); },
    create: async ({ data }) => { if (failWrite) throw new Error('write failed'); const row = { id: `image-${rows.length}`, ...data }; rows.push(row); return row; },
  },
  $queryRaw: async () => [{ id: 'product' }],
  $transaction: async callback => { const before = rows.map(row => ({ ...row })); try { return await callback(database); } catch (error) { rows = before; throw error; } },
};
stub('../src/lib/db.ts', { db: database });
stub('../src/lib/admin/auth-check.ts', { verifyAdminAccess: async () => ({ authorized, status: 403, error: 'Forbidden' }) });
stub('../src/server/products.ts', { invalidateCatalogCache: () => { invalidated = true; } });
stub('../src/server/storage.ts', { persistentStore: new Proxy({}, { get() { throw new Error('Local fallback forbidden'); } }) });
stub('../src/lib/supabase/admin.ts', { getAdminClient: () => { throw new Error('External storage forbidden'); } });
const storage = require('../src/lib/supabase/storage.ts');
Object.assign(storage, {
  uploadFile: async (_bucket, key) => { if (failUpload && uploads.length) throw new Error('upload failed'); const uploaded = { url: `https://storage.example/${key}`, path: key }; uploads.push(uploaded); return uploaded; },
  deleteFiles: async (bucket, paths) => { assert.equal(bucket, 'product-images'); deleted.push(...paths); return true; },
});
const { POST } = require('../src/app/api/admin/products/[id]/images/upload/route.ts');
const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
function request(count = 1, extras = {}) {
  const form = new FormData();
  for (let i = 0; i < count; i++) form.append('files', new Blob([png]), 'image.png');
  for (const [key, value] of Object.entries(extras)) form.set(key, value);
  return { formData: async () => form };
}
function reset() { authorized = exists = true; failUpload = failWrite = failRead = invalidated = false; uploads = []; deleted = []; rows = [{ id: 'existing', url: 'https://storage.example/existing', position: 4, isPrimary: true }]; }
let count = 0;
async function test(name, run) { reset(); await run(); count++; console.log('PASS:', name); }
(async () => {
  await test('revoked admin cannot upload', async () => { authorized = false; assert.equal((await POST(request(), { params: { id: 'product' } })).status, 403); assert.equal(uploads.length, 0); });
  await test('missing product cannot create orphan files', async () => { exists = false; assert.equal((await POST(request(), { params: { id: 'missing' } })).status, 404); assert.equal(uploads.length, 0); });
  await test('successful upload persists storage URL, real ID and ordered primary state', async () => {
    const response = await POST(request(2, { isPrimary: 'true' }), { params: { id: 'product' } });
    assert.equal(response.status, 200); const body = await response.json();
    assert.equal(body.images.length, 2); assert.equal(body.images[0].url, uploads[0].url); assert.equal(body.images[0].id, rows[1].id);
    assert.deepEqual(rows.map(row => row.position), [4, 5, 6]); assert.deepEqual(rows.map(row => row.isPrimary), [false, true, false]); assert.ok(invalidated);
  });
  await test('database failure rolls back primary state and cleans only new objects', async () => {
    failWrite = true; assert.equal((await POST(request(2, { isPrimary: 'true' }), { params: { id: 'product' } })).status, 503);
    assert.equal(rows.length, 1); assert.ok(rows[0].isPrimary); assert.deepEqual(deleted, uploads.map(image => image.path)); assert.equal(invalidated, false);
  });
  await test('partial storage batch failure cleans uploaded objects', async () => { failUpload = true; assert.equal((await POST(request(2), { params: { id: 'product' } })).status, 503); assert.equal(rows.length, 1); assert.deepEqual(deleted, [uploads[0].path]); });
  await test('uncertain database state retains objects rather than breaking references', async () => { failWrite = failRead = true; assert.equal((await POST(request(), { params: { id: 'product' } })).status, 503); assert.equal(deleted.length, 0); });
  await test('invalid second image prevents all storage writes', async () => { const req = request(); const form = await req.formData(); form.append('files', new Blob(['invalid']), 'bad.png'); assert.equal((await POST(req, { params: { id: 'product' } })).status, 400); assert.equal(uploads.length, 0); });
  await test('invalid multipart file value returns 400', async () => { assert.equal((await POST(request(0, { files: 'not-a-file' }), { params: { id: 'product' } })).status, 400); });
  await test('inline data URL is rejected', async () => { assert.equal((await POST(request(0, { imageUrl: 'data:image/png;base64,AAAA' }), { params: { id: 'product' } })).status, 400); });
  await test('HTTPS attachment persists without upload', async () => { assert.equal((await POST(request(0, { imageUrl: 'https://storage.example/photo.png' }), { params: { id: 'product' } })).status, 200); assert.equal(rows[1].url, 'https://storage.example/photo.png'); assert.equal(uploads.length, 0); });
  console.log(`${count} product image upload tests passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
