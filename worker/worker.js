const query = `
query($cursor: String) {
  prs: search(query: "author:JosephLahiru is:pr is:public", type: ISSUE) { issueCount }
  issues: search(query: "author:JosephLahiru is:issue is:public", type: ISSUE) { issueCount }
  user(login: "JosephLahiru") {
    name
    followers { totalCount }
    contributionsCollection {
      commits: commitContributionsByRepository(maxRepositories: 100) {
        repository { isPrivate }
        contributions { totalCount }
      }
      reviews: pullRequestReviewContributionsByRepository(maxRepositories: 100) {
        repository { isPrivate }
        contributions { totalCount }
      }
    }
    repositoriesContributedTo(first: 100, includeUserRepositories: true,
                              contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY]) {
      nodes { isPrivate }
      pageInfo { hasNextPage }
    }
    repositories(first: 50, after: $cursor, ownerAffiliations: OWNER,
                 privacy: PUBLIC, isFork: false) {
      pageInfo { endCursor hasNextPage }
      nodes {
        stargazerCount
        languages(first: 20, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
      }
    }
  }
}
`;

const icons = [
  "M8 1l2 4.5 5 .6-3.7 3.5 1 5L8 12l-4.3 2.6 1-5L1 6.1l5-.6Z",
  "M1 8a7 7 0 1 1 2 5M1 4v4h4M8 4v4l3 2",
  "M3 5v6M10 3h3v8M11 1l-2 2 2 2M1 3a2 2 0 1 0 4 0 2 2 0 1 0-4 0M1 13a2 2 0 1 0 4 0 2 2 0 1 0-4 0M11 13a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  "M1 8a7 7 0 1 0 14 0 7 7 0 1 0-14 0M8 4v5m0 2v1",
  "M3 14V2h10v10H3m3 0v4l2-1 2 1v-4"
];

function escapeXml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function card(width, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="195" viewBox="0 0 ${width} 195" role="img">
<title>${title}</title>
<rect x=".5" y=".5" width="${width-1}" height="194" rx="5" fill="#040404" stroke="#18d26e"/>
<g font-family="Segoe UI,Arial,sans-serif" fill="#fff" font-size="14">
<text x="25" y="34" font-size="19" font-weight="bold" fill="#18d26e">${title}</text>
${body.join('\n')}
</g>
</svg>
`;
}

function languages(repos) {
  const sizes = new Map();
  for (const repo of repos) {
    for (const {size, node} of repo.languages.edges) {
      const previous = sizes.get(node.name)?.size || 0;
      sizes.set(node.name, {...node, size: previous + size});
    }
  }
  const top = [...sizes.values()].sort((a,b) => b.size - a.size).slice(0,8);
  const total = top.reduce((n, lang) => n + lang.size, 0);
  if (!total) throw Error('Missing language data');
  const bar = ['<clipPath id="bar"><rect x="25" y="52" width="258" height="8" rx="5"/></clipPath>'];
  const labels = [];
  let x = 25;
  top.forEach(({name, size, color}, i) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#888888';
    const width = 258 * size / total;
    bar.push(`<rect clip-path="url(#bar)" x="${x.toFixed(2)}" y="52" width="${width.toFixed(2)}" height="8" fill="${color}"/>`);
    x += width;
    const left = i < 4 ? 30 : 153;
    const y = 94 + 26 * (i % 4);
    labels.push(`<circle cx="${left}" cy="${y-4}" r="5" fill="${color}"/>`,
      `<text x="${left+11}" y="${y}" font-size="11">${escapeXml(name)} ${(100*size/total).toFixed(2)}%</text>`);
  });
  return card(310, 'Most Used Languages', bar.concat(labels));
}

// https://github.com/anuraghazra/github-readme-stats/blob/master/src/calculateRank.js
function rank(commits, prs, issues, reviews, stars, followers) {
  const cdf = x => 1 - 2 ** (-x);
  const score = (2*cdf(commits/250) + 3*cdf(prs/50) + cdf(issues/25) +
    cdf(reviews/2) + 4*stars/(stars+50) + followers/(followers+10)) / 12;
  const index = [1,12.5,25,37.5,50,62.5,75,87.5,100].findIndex(v => 100*(1-score) <= v);
  return {score, grade: ['S','A+','A','A-','B+','B','B-','C+','C'][index]};
}

function stats({user, prs, issues}, repos) {
  const activity = user.contributionsCollection;
  const contributed = user.repositoriesContributedTo;
  if (contributed.pageInfo.hasNextPage || Object.values(activity).some(items => items.length >= 100))
    throw Error('Annual activity exceeds query bounds');
  const count = items => items.reduce((n, item) => n + (item?.repository?.isPrivate === false ? item.contributions.totalCount : 0), 0);
  const stars = repos.reduce((n,r) => n+r.stargazerCount, 0);
  const commits = count(activity.commits);
  const {grade, score} = rank(commits, prs.issueCount, issues.issueCount, count(activity.reviews), stars, user.followers.totalCount);
  const rows = [
    ['Total Stars Earned:', stars],
    ['Public commits (last year):', commits],
    ['Total PRs:', prs.issueCount],
    ['Total Issues:', issues.issueCount],
    ['Public repos (last year):', contributed.nodes.filter(r => r?.isPrivate === false).length],
  ];
  const body = [];
  rows.forEach(([label, value], i) => {
    const y = 67 + 25*i;
    body.push(`<path transform="translate(25 ${y-13})" d="${icons[i]}" stroke="#18d26e" stroke-width="1.5" fill="none"/>`,
      `<text x="50" y="${y}" font-weight="bold">${label}</text>`,
      `<text x="246" y="${y}" font-weight="bold">${value.toLocaleString('en-US')}</text>`);
  });
  const arc = 80*Math.PI;
  body.push(`<g transform="translate(383 111)" fill="none" stroke="#18d26e" stroke-width="6">
<circle r="40" opacity=".2"/>
<circle r="40" transform="rotate(-90)" stroke-linecap="round" stroke-dasharray="${(arc*score).toFixed(2)} ${arc.toFixed(2)}"/>
</g>
<text x="383" y="119" font-size="24" font-weight="bold" text-anchor="middle">${grade}</text>`);
  return card(470, escapeXml(user.name || 'JosephLahiru') + "'s GitHub Stats", body);
}

async function refresh(env) {
  if (!env.GITHUB_TOKEN) throw Error('Missing GitHub secret');
  let cursor = null, data;
  const repos = [];
  do {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        'User-Agent': 'JosephLahiru-profile-cards',
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN,
      },
      body: JSON.stringify({query, variables: {cursor}}),
    });
    if (!response.ok) throw Error('GitHub returned ' + response.status);
    const result = await response.json();
    if (result.errors?.length || !result.data?.user) throw Error('Incomplete GitHub response');
    data = result.data;
    const page = data.user.repositories;
    repos.push(...page.nodes);
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  const pair = {'/stats.svg': stats(data, repos), '/top-langs.svg': languages(repos), updated: new Date().toISOString()};
  await env.CARDS.put('pair', JSON.stringify(pair));
  return pair;
}

let initializing;
export default {
  async scheduled(event, env) {
    await refresh(env);
  },
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!['/stats.svg','/top-langs.svg'].includes(path)) return new Response('Not found', {status:404});
    if (!['GET','HEAD'].includes(request.method)) return new Response(null, {status:405});
    try {
      let pair = await env.CARDS.get('pair', 'json');
      if (!pair) {
        initializing ??= refresh(env).finally(() => { initializing = undefined; });
        pair = await initializing;
      }
      return new Response(request.method === 'HEAD' ? null : pair[path], {headers:{
        'Content-Type':'image/svg+xml; charset=utf-8',
        'Cache-Control':'public, max-age=3600',
        'X-Content-Type-Options':'nosniff',
        'X-Cards-Updated': pair.updated,
      }});
    } catch (err) {
      console.error(err.message);
      return new Response('Cards unavailable', {status:503, headers:{'Cache-Control':'no-store'}});
    }
  }
};
