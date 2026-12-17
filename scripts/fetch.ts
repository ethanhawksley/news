import fs from 'node:fs';

const todayDate = new Date().toISOString().split('T')[0];
const todayFile = `src/content/days/${todayDate}.json`;
const force = process.argv.includes('--force');

if (fs.existsSync(todayFile) && !force) {
  console.warn('today already exists, exiting.');
  process.exit();
}

const blockedDomains = [
  'twitter.com',
  'x.com',
  'reddit.com',
  'linkedin.com',
  'youtube.com',
  'youtu.be',
];

function isBlocked(url: string) {
  const domain = new URL(url).hostname;

  const isBlockedDomain = blockedDomains.some(
    (blockedDomain) =>
      domain === blockedDomain || domain.endsWith(`.${blockedDomain}`),
  );

  const isStatusDomain = domain.startsWith('status.');

  return isBlockedDomain || isStatusDomain;
}

const bareUsernameDomains = new Set([
  'github.com',
  'codeberg.org',
  'gitlab.org',
  'huggingface.co',
  'dev.to',
  'medium.com',
  'buttondown.com',
  'patreon.com',
]);

function getDomain(url: string) {
  const urlObject = new URL(url);
  let domain = urlObject.hostname;

  // Strip leading www.
  domain = domain.replace(/^www\d*\./, '');

  if (bareUsernameDomains.has(domain) || urlObject.pathname.startsWith('/@')) {
    domain += '/' + urlObject.pathname.split('/')[1];
  }

  return domain;
}

function shuffleArray(array: any[]) {
  let currentIndex = array.length;

  while (currentIndex != 0) {
    let randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;

    [array[currentIndex], array[randomIndex]] = [
      array[randomIndex],
      array[currentIndex],
    ];
  }
}

const timestampInSeconds = Math.floor(Date.now() / 1000);
const timestamp36HoursAgoInSeconds = timestampInSeconds - 60 * 60 * 36;
const timestamp48HoursAgoInSeconds = timestampInSeconds - 60 * 60 * 48;

const hnResponse = await fetch(
  `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=50&numericFilters=created_at_i%3E${timestamp36HoursAgoInSeconds}`,
  { headers: { 'User-Agent': 'news.hawksley.dev aggregator' } },
);
const hnJson = await hnResponse.json();

const hnPosts: any[] = hnJson.hits;

const lobstersResponse = await fetch('https://lobste.rs/hottest.json', {
  headers: { 'User-Agent': 'news.hawksley.dev aggregator' },
});

let lobstersPosts = await lobstersResponse.json();

const dayFiles = fs.readdirSync('src/content/days');
const previousUrls = new Set();

for (const dayFile of dayFiles) {
  if (dayFile === `${todayDate}.json`) continue;

  const fileContent = JSON.parse(
    fs.readFileSync(`src/content/days/${dayFile}`, 'utf-8'),
  );

  for (const story of fileContent.hn) {
    previousUrls.add(story.url);
  }
  for (const story of fileContent.lobsters) {
    previousUrls.add(story.url);
  }
}

hnPosts.sort((a, b) => b.points - a.points);

lobstersPosts = lobstersPosts
  .filter((post) => {
    const creationTimestampInSeconds = Math.floor(
      new Date(post.created_at).getTime() / 1000,
    );
    const isYoungerThan48HoursOld =
      creationTimestampInSeconds > timestamp48HoursAgoInSeconds;

    const isFilteredTopic =
      post.tags.includes('ai') ||
      post.tags.includes('vibecoding') ||
      post.tags.includes('meta');

    return isYoungerThan48HoursOld && !isFilteredTopic;
  })
  .sort((a, b) => b.score - a.score);

const todayHnPosts = [];
for (const post of hnPosts) {
  if (!post.url || !post.title || !post.objectID || isBlocked(post.url))
    continue;

  if (!previousUrls.has(post.url)) {
    previousUrls.add(post.url);

    todayHnPosts.push({
      url: post.url,
      title: post.title,
      domain: getDomain(post.url),
      comments: `https://news.ycombinator.com/item?id=${post.objectID}`,
    });

    if (todayHnPosts.length === 6) {
      break;
    }
  }
}

const todayLobstersPosts = [];
for (const post of lobstersPosts) {
  if (!post.url || !post.title || !post.comments_url || isBlocked(post.url))
    continue;

  if (!previousUrls.has(post.url)) {
    previousUrls.add(post.url);

    todayLobstersPosts.push({
      url: post.url,
      title: post.title,
      domain: getDomain(post.url),
      comments: post.comments_url,
    });

    if (todayLobstersPosts.length === 4) {
      break;
    }
  }
}

shuffleArray(todayHnPosts);
shuffleArray(todayLobstersPosts);

const jsonData = {
  date: todayDate,
  hn: todayHnPosts,
  lobsters: todayLobstersPosts,
};
const jsonString = JSON.stringify(jsonData);

fs.writeFileSync(`src/content/days/${todayDate}.json`, jsonString);
