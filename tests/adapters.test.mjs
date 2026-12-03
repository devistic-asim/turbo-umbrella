import assert from 'node:assert/strict';
import test from 'node:test';
import { mixHash } from '../assets/potd.js';
import { breedLabel } from '../assets/adapters/shared.js';
import { dogCeo, flattenBreeds } from '../assets/adapters/dog-ceo.js';
import { randomDog } from '../assets/adapters/random-dog.js';
import { theCatApi } from '../assets/adapters/the-cat-api.js';
import { cataas, CATAAS_COUNT } from '../assets/adapters/cataas.js';
import { randomFox, FOX_COUNT } from '../assets/adapters/random-fox.js';
import { randomDuck, DUCK_COUNT } from '../assets/adapters/random-duck.js';
import { bunnies, BUNNY_COUNT } from '../assets/adapters/bunnies.js';
import { capy } from '../assets/adapters/capy.js';
import { SourceError } from '../assets/adapters/shared.js';
import { failureText, fetchNext, fetchStablePlan } from '../assets/adapters/registry.js';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('breed labels read the way people say them', () => {
  assert.equal(breedLabel('husky', null), 'Husky');
  assert.equal(breedLabel('australian', 'shepherd'), 'Australian Shepherd');
  assert.equal(breedLabel('bulldog', 'french'), 'French Bulldog');
  assert.equal(breedLabel('terrier', 'yorkshire'), 'Yorkshire Terrier');
  assert.equal(breedLabel('retriever', 'golden'), 'Golden Retriever');
  assert.equal(breedLabel('germanshepherd', null), 'German Shepherd');
});

test('flattenBreeds keeps sub-breeds and drops odd keys', () => {
  const breeds = flattenBreeds({
    husky: [],
    hound: ['afghan', 'basset'],
    'not a breed': [],
    australian: ['shepherd'],
  });
  assert.deepEqual(breeds.map((item) => item.path), [
    'australian/shepherd',
    'hound/afghan',
    'hound/basset',
    'husky',
  ]);
  assert.equal(breeds[0].label, 'Australian Shepherd');
});

test('Dog CEO random picture and error body', async () => {
  const ok = await dogCeo.fetchRandom({
    fetch: async () => jsonResponse({
      status: 'success',
      message: 'https://images.dog.ceo/breeds/husky/n02110185_1469.jpg',
    }),
  });
  assert.equal(ok.sourceId, 'dog-ceo');
  assert.equal(ok.blobOk, true);
  assert.equal(ok.url, 'https://images.dog.ceo/breeds/husky/n02110185_1469.jpg');

  await assert.rejects(
    () => dogCeo.fetchRandom({
      fetch: async () => jsonResponse({ status: 'error', message: 'Breed not found' }),
    }),
    /Breed not found/,
  );
});

test('a breed request stays on Dog CEO and rejects a path that is not a breed', async () => {
  const calls = [];
  await assert.rejects(
    () => fetchNext({
      pet: 'dog',
      breed: 'husky',
      breedLabel: 'Husky',
      fetch: async (url) => {
        calls.push(String(url));
        return jsonResponse({ status: 'error', message: 'nope' });
      },
    }),
    (error) => {
      assert.equal(error.attempts.length, 1);
      assert.equal(error.attempts[0].id, 'dog-ceo');
      return true;
    },
  );
  assert.deepEqual(calls, ['https://dog.ceo/api/breed/husky/images/random']);

  let called = false;
  await assert.rejects(
    () => fetchNext({
      pet: 'dog',
      breed: '../husky',
      fetch: async () => {
        called = true;
        return jsonResponse({});
      },
    }),
    SourceError,
  );
  assert.equal(called, false);
});

test('dog fallback skips a failed Dog CEO response and does not invent a URL', async () => {
  const calls = [];
  const { image } = await fetchNext({
    pet: 'dog',
    fetch: async (url) => {
      calls.push(String(url));
      if (String(url).includes('dog.ceo')) return jsonResponse({ status: 'error', message: 'down' });
      if (String(url).includes('thedogapi')) {
        return jsonResponse([{ id: 'abc', url: 'https://cdn2.thedogapi.com/images/abc.jpg', width: 8, height: 8 }]);
      }
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.equal(image.sourceId, 'the-dog-api');
  assert.equal(image.blobOk, false);
  assert.equal(image.url, 'https://cdn2.thedogapi.com/images/abc.jpg');
  assert.equal(calls.some((url) => url.includes('random.dog')), false);
});

test('when every dog source fails, the error lists them and has no picture', async () => {
  await assert.rejects(
    () => fetchNext({
      pet: 'dog',
      fetch: async () => jsonResponse({ status: 'error' }, 503),
    }),
    (error) => {
      assert.equal(error.attempts.map((item) => item.id).join(','), 'dog-ceo,the-dog-api,random-dog');
      assert.equal(error.url, undefined);
      const text = failureText('dogs', error);
      assert.match(text, /does not substitute/);
      assert.doesNotMatch(text, /https?:/);
      return true;
    },
  );
});

test('random.dog skips videos', async () => {
  let n = 0;
  const image = await randomDog.fetchRandom({
    fetch: async () => {
      n += 1;
      const url = n === 1 ? 'https://random.dog/clip.mp4' : 'https://random.dog/still.jpg';
      return jsonResponse({ url, fileSizeBytes: 10 });
    },
  });
  assert.equal(image.url, 'https://random.dog/still.jpg');
  assert.equal(n, 2);
});

test('The Cat API reads the search array', async () => {
  const image = await theCatApi.fetchRandom({
    fetch: async () => jsonResponse([{ id: 'abc', url: 'https://cdn2.thecatapi.com/images/abc.jpg', width: 10, height: 12 }]),
  });
  assert.equal(image.pet, 'cat');
  assert.equal(image.blobOk, false);
  assert.equal(image.width, 10);
});

test('CATAAS random and stable catalog', async () => {
  const randomImage = await cataas.fetchRandom({
    fetch: async () => jsonResponse({ id: 'Abc_1', tags: ['cute'], mimetype: 'image/jpeg' }),
  });
  assert.equal(randomImage.url, 'https://cataas.com/cat/Abc_1');

  const stable = await cataas.fetchStable({
    hash: 0,
    fetch: async (url) => {
      assert.equal(new URL(url).searchParams.get('skip'), '0');
      return jsonResponse([{ id: 'pin', mimetype: 'image/jpeg' }]);
    },
  });
  assert.equal(stable.url, 'https://cataas.com/cat/pin');
  assert.ok(CATAAS_COUNT > 1000);

  await assert.rejects(
    () => cataas.fetchRandom({
      fetch: async () => jsonResponse({ id: 'a/b', mimetype: 'image/jpeg' }),
    }),
    /unexpected id/,
  );
});

test('cat of the day uses the stable catalog, not the random cat search', async () => {
  const calls = [];
  const image = await fetchStablePlan(
    { period: 'daily', key: '2026-12-03', hash: 5, pet: 'cat' },
    {
      fetch: async (url) => {
        calls.push(String(url));
        assert.equal(String(url).includes('thecatapi'), false);
        return jsonResponse([{ id: 'daycat', mimetype: 'image/png' }]);
      },
    },
  );
  assert.equal(image.sourceId, 'cataas');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /skip=5/);
});

test('fox pictures are pinned to the numbered set', async () => {
  assert.equal((await randomFox.fetchStable({ hash: 0 })).url, 'https://randomfox.ca/images/1.jpg');
  assert.equal((await randomFox.fetchStable({ hash: FOX_COUNT - 1 })).url, `https://randomfox.ca/images/${FOX_COUNT}.jpg`);
  assert.equal((await randomFox.fetchStable({ hash: FOX_COUNT })).url, 'https://randomfox.ca/images/1.jpg');
  const randomImage = await randomFox.fetchRandom({
    fetch: async () => jsonResponse({ image: 'https://randomfox.ca/images/42.jpg', link: 'https://randomfox.ca/?i=42' }),
  });
  assert.equal(randomImage.url, 'https://randomfox.ca/images/42.jpg');
  await assert.rejects(
    () => randomFox.fetchRandom({
      fetch: async () => jsonResponse({ image: 'https://example.com/fox.jpg' }),
    }),
    /unexpected/i,
  );
});

test('duck pictures are https numbered files and do not need the JSON API', async () => {
  let called = false;
  const image = await randomDuck.fetchRandom({
    rng: () => 0,
    fetch: async () => {
      called = true;
      return jsonResponse({});
    },
  });
  assert.equal(called, false);
  assert.equal(image.url, 'https://random-d.uk/api/1.jpg');
  assert.equal(image.blobOk, false);
  assert.match(image.credit, /random-d\.uk/);
  const last = await randomDuck.fetchStable({ hash: DUCK_COUNT - 1 });
  assert.equal(last.url, `https://random-d.uk/api/${DUCK_COUNT}.jpg`);
  const wrapped = await randomDuck.fetchStable({ hash: DUCK_COUNT });
  assert.equal(wrapped.url, 'https://random-d.uk/api/1.jpg');
});

test('bunny stills come from posters, not the large gif', async () => {
  const image = await bunnies.fetchRandom({
    fetch: async () => jsonResponse({
      id: '4',
      media: { gif: 'https://bunnies.media/gif/4.gif', poster: 'https://bunnies.media/poster/4.png' },
    }),
  });
  assert.equal(image.url, 'https://bunnies.media/poster/4.png');
  assert.equal((await bunnies.fetchStable({ hash: BUNNY_COUNT - 1 })).url, `https://bunnies.media/poster/${BUNNY_COUNT}.png`);
  await assert.rejects(
    () => bunnies.fetchRandom({
      fetch: async () => jsonResponse({ media: { poster: 'https://example.com/x.png' } }),
    }),
    /still picture/,
  );
});

test('capy.lol http addresses are rewritten to https and the catalog is sorted', async () => {
  const fetch = async (url) => {
    if (String(url).includes('capybaras')) {
      return jsonResponse({
        success: true,
        data: [
          { url: 'http://api.capy.lol/v1/capybara/2', index: 2, alt: 'Second capybara.', width: 4, height: 5 },
          { url: 'http://api.capy.lol/v1/capybara/1', index: 1, alt: 'First capybara.', width: 4, height: 5 },
        ],
      });
    }
    return jsonResponse({
      success: true,
      data: { url: 'http://api.capy.lol/v1/capybara/9', index: 9, alt: 'A capybara sitting.', width: 3, height: 3 },
    });
  };
  const randomImage = await capy.fetchRandom({ fetch });
  assert.equal(randomImage.url, 'https://api.capy.lol/v1/capybara/9');
  assert.match(randomImage.alt, /sitting/);
  const stable = await capy.fetchStable({ fetch, hash: 1, cache: {} });
  assert.equal(stable.url, 'https://api.capy.lol/v1/capybara/2');
});

test('dog of the day uses the breed catalog and no other dog API', async () => {
  const calls = [];
  const image = await fetchStablePlan(
    { period: 'daily', key: '2026-12-03', hash: 0, pet: 'dog' },
    {
      cache: {},
      fetch: async (url) => {
        calls.push(String(url));
        assert.equal(String(url).includes('thedogapi') || String(url).includes('random.dog'), false);
        if (String(url).includes('/breeds/list/all')) {
          return jsonResponse({ status: 'success', message: { husky: [], hound: ['afghan'] } });
        }
        return jsonResponse({
          status: 'success',
          message: [
            'https://images.dog.ceo/breeds/hound-afghan/b.jpg',
            'https://images.dog.ceo/breeds/hound-afghan/a.jpg',
          ],
        });
      },
    },
  );
  assert.equal(image.sourceId, 'dog-ceo');
  assert.equal(image.breed, 'Afghan Hound');
  const urls = [
    'https://images.dog.ceo/breeds/hound-afghan/a.jpg',
    'https://images.dog.ceo/breeds/hound-afghan/b.jpg',
  ];
  assert.equal(image.url, urls[mixHash(0) % urls.length]);
  assert.equal(calls.length, 2);
});

test('an unexpected picture host is refused', async () => {
  await assert.rejects(
    () => dogCeo.fetchRandom({
      fetch: async () => jsonResponse({ status: 'success', message: 'https://example.com/dog.jpg' }),
    }),
    /unexpected host/i,
  );
});
