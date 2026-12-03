/**
 * Live check of the sources Pet Pics ships with.
 * Run: node tests/smoke.mjs
 * A failed check means a source changed shape, CORS, or catalog size.
 */

const ORIGIN = 'http://127.0.0.1:4173';

const checks = [];

function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function probe(url) {
  const response = await fetch(url, {
    headers: { origin: ORIGIN, accept: '*/*' },
    redirect: 'follow',
  });
  const type = response.headers.get('content-type') || '';
  const acao = response.headers.get('access-control-allow-origin');
  let text = '';
  if (type.includes('json') || type.startsWith('text/')) text = await response.text();
  else await response.body?.cancel();
  return { status: response.status, type, acao, text, final: response.url };
}

async function check(name, fn) {
  try {
    await fn();
    if (!checks.some((item) => item.name === name)) record(name, true, '');
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await check('dog.ceo random', async () => {
  const res = await probe('https://dog.ceo/api/breeds/image/random');
  assert(res.status === 200, `HTTP ${res.status}`);
  assert(res.acao === '*', `ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(data.status === 'success' && data.message.startsWith('https://images.dog.ceo/'), 'shape');
  const image = await probe(data.message);
  assert(image.status === 200 && image.type.startsWith('image/'), image.type);
  assert(image.acao === '*', `image ACAO ${image.acao}`);
  record('dog.ceo random', true, 'json and image CORS *');
});

await check('dog.ceo breeds', async () => {
  const res = await probe('https://dog.ceo/api/breeds/list/all');
  const data = JSON.parse(res.text);
  assert(res.acao === '*' && data.status === 'success' && data.message.husky, 'breed list');
  const one = await probe('https://dog.ceo/api/breed/australian/shepherd/images/random');
  const body = JSON.parse(one.text);
  assert(body.status === 'success' && body.message.includes('/australian-shepherd/'), body.message);
  record('dog.ceo breeds', true, 'list and australian shepherd');
});

await check('the cat api', async () => {
  const res = await probe('https://api.thecatapi.com/v1/images/search?limit=1');
  assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(Array.isArray(data) && data[0].url.startsWith('https://cdn2.thecatapi.com/'), 'shape');
  const image = await probe(data[0].url);
  assert(image.status === 200 && image.type.startsWith('image/'), image.type);
  assert(!image.acao, `image CORS appeared: ${image.acao}`);
  record('the cat api', true, 'json CORS *; image bytes blocked');
});

await check('the dog api', async () => {
  const res = await probe('https://api.thedogapi.com/v1/images/search?limit=1');
  assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(data[0].url.startsWith('https://cdn2.thedogapi.com/'), data[0].url);
  const image = await probe(data[0].url);
  assert(image.status === 200 && image.type.startsWith('image/'), image.type);
  assert(!image.acao, `image CORS appeared: ${image.acao}`);
  record('the dog api', true, 'json CORS *; image bytes blocked');
});

await check('cataas', async () => {
  const res = await probe('https://cataas.com/cat?json=true');
  assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(typeof data.id === 'string', 'id');
  const image = await probe(`https://cataas.com/cat/${data.id}`);
  assert(image.status === 200 && image.type.startsWith('image/') && image.acao === '*', image.type);
  const end = await probe('https://cataas.com/api/cats?limit=1&skip=2211');
  const after = await probe('https://cataas.com/api/cats?limit=1&skip=2212');
  const endBody = JSON.parse(end.text);
  const afterBody = JSON.parse(after.text);
  assert(Array.isArray(endBody) && endBody.length === 1, 'catalog end moved earlier than skip 2211');
  if (afterBody.length > 0) {
    record('cataas', true, 'works; catalog grew past 2212, CATAAS_COUNT can be raised');
    return;
  }
  record('cataas', true, 'catalog count still 2212');
});

await check('randomfox', async () => {
  const res = await probe('https://randomfox.ca/floof/');
  assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(/randomfox\.ca\/images\/\d+\.jpg/.test(data.image), data.image);
  const last = await probe('https://randomfox.ca/images/124.jpg');
  const extra = await probe('https://randomfox.ca/images/125.jpg');
  assert(last.status === 200 && last.type.startsWith('image/') && last.acao === '*', '124');
  assert(extra.status === 404, `125 is ${extra.status}; FOX_COUNT may need an update`);
  record('randomfox', true, '1.jpg–124.jpg');
});

await check('random.dog', async () => {
  let imageUrl = '';
  for (let i = 0; i < 4 && !/\.(jpe?g|png|gif|webp)(\?|$)/i.test(imageUrl); i += 1) {
    const res = await probe('https://random.dog/woof.json');
    assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
    imageUrl = JSON.parse(res.text).url;
  }
  assert(/\.(jpe?g|png|gif|webp)(\?|$)/i.test(imageUrl), `no still picture in ${imageUrl}`);
  const image = await probe(imageUrl);
  assert(image.status === 200 && image.type.startsWith('image/') && image.acao === '*', image.type);
  record('random.dog', true, imageUrl);
});

await check('random-d.uk', async () => {
  const json = await probe('https://random-d.uk/api/v2/random');
  assert(json.status === 200 && json.text.includes('random-d.uk'), 'json shape');
  assert(!json.acao, `JSON CORS appeared: ${json.acao}`);
  const image = await probe('https://random-d.uk/api/559.jpg');
  const extra = await probe('https://random-d.uk/api/560.jpg');
  assert(image.status === 200 && image.type.startsWith('image/'), image.type);
  assert(!image.acao, `image CORS appeared: ${image.acao}`);
  assert(extra.status === 404, `560 is ${extra.status}; DUCK_COUNT may need an update`);
  record('random-d.uk', true, 'JSON and image bytes have no CORS; 1.jpg–559.jpg');
});

await check('bunnies.io', async () => {
  const res = await probe('https://api.bunnies.io/v2/loop/random/?media=gif,png');
  assert(res.status === 200 && res.acao === ORIGIN, `ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(/^https:\/\/bunnies\.media\/poster\/\d+\.png$/.test(data.media.poster), data.media.poster);
  const poster = await probe(data.media.poster);
  assert(poster.status === 200 && poster.type.startsWith('image/') && poster.acao === '*', poster.type);
  const edge = await probe('https://bunnies.media/poster/163.png');
  const extra = await probe('https://bunnies.media/poster/164.png');
  assert(edge.status === 200, 'poster 163');
  assert(extra.status === 404, `164 is ${extra.status}; BUNNY_COUNT may need an update`);
  record('bunnies.io', true, 'API reflects Origin; posters CORS *');
});

await check('capy.lol', async () => {
  const res = await probe('https://api.capy.lol/v1/capybara?json=true');
  assert(res.status === 200 && res.acao === '*', `HTTP ${res.status} ACAO ${res.acao}`);
  const data = JSON.parse(res.text);
  assert(data.success === true && data.data.index > 0, 'shape');
  const image = await probe(`https://api.capy.lol/v1/capybara/${data.data.index}`);
  assert(image.status === 200 && image.type.startsWith('image/') && image.acao === '*', image.type);
  const list = await probe('https://api.capy.lol/v1/capybaras?json=true');
  const catalog = JSON.parse(list.text);
  assert(catalog.success === true && catalog.data.length >= 20, `count ${catalog.data?.length}`);
  record('capy.lol', true, `catalog ${catalog.data.length}; image https CORS *`);
});

const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} sources passed`);
if (failed.length) process.exit(1);
