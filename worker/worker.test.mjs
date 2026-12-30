import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const request = (file, method = 'GET') => new Request('https://example.org/' + file, {method});

test('public cards share a cached pair and survive a failed refresh', async t => {
  let pair;
  const env = {
    GITHUB_TOKEN: 'test',
    CARDS: {
      get: async () => pair,
      put: async (key, value) => {
        assert.equal(key, 'pair');
        pair = JSON.parse(value);
      },
    },
  };
  const repo = {isPrivate: false};
  const hidden = {isPrivate: true};
  const api = t.mock.method(globalThis, 'fetch', async (_, options) => {
    const {cursor} = JSON.parse(options.body).variables;
    const user = {
      name: 'A & B',
      followers: {totalCount: 3},
      contributionsCollection: {
        commits: [repo, hidden, null].map(repository => ({repository, contributions: {totalCount: 5}})),
        reviews: [],
      },
      repositoriesContributedTo: {nodes: [repo, hidden, null], pageInfo: {hasNextPage: false}},
      repositories: {
        pageInfo: {endCursor: 'next', hasNextPage: !cursor},
        nodes: [{
          stargazerCount: 4,
          languages: {edges: [{size: 100, node: {name: cursor ? 'Java' : 'Python'}}]},
        }],
      },
    };
    return Response.json({data: {user, prs: {issueCount: 2}, issues: {issueCount: 0}}});
  });
  const response = await worker.fetch(request('stats.svg'), env);
  assert.equal(response.status, 200);
  const svg = await response.text();
  assert.match(svg, /A &amp; B/);
  assert.match(svg, /y="67" font-weight="bold">8</);
  assert.match(svg, /y="92" font-weight="bold">5</);
  assert.match(svg, /y="167" font-weight="bold">1</);
  const langs = await worker.fetch(request('top-langs.svg'), env);
  assert.match(await langs.text(), /Java 50.00%/);
  assert.equal(api.mock.callCount(), 2);
  await worker.scheduled({}, env);
  assert.equal(api.mock.callCount(), 4);
  api.mock.mockImplementation(async () => new Response(null, {status: 502}));
  await assert.rejects(worker.scheduled({}, env), /502/);
  assert.equal(await (await worker.fetch(request('stats.svg'), env)).text(), svg);
  assert.equal((await worker.fetch(request('stats.svg','HEAD'), env)).body, null);
  assert.equal((await worker.fetch(request('stats.svg','POST'), env)).status, 405);
  assert.equal((await worker.fetch(request('unknown'), env)).status, 404);
});
