// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const here = new URL(".", import.meta.url);
const config = JSON.parse(await readFile(new URL("config.json", here), "utf8"));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log("No GITHUB_TOKEN set, so nothing was fetched. The cards will use sample data.");
  process.exit(0);
}

async function graphql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub GraphQL request failed (${res.status}): ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data;
}

const MAIN = `
query ($login: String!) {
  user(login: $login) {
    login
    name
    createdAt
    followers { totalCount }
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name
          url
          description
          primaryLanguage { name color }
          repositoryTopics(first: 3) { nodes { topic { name } } }
        }
      }
    }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const YEAR = `
query ($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { weeks { contributionDays { date contributionCount } } }
    }
  }
}`;

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const days = (calendar) => calendar.weeks.flatMap((week) => week.contributionDays);

const { user } = await graphql(MAIN, { login: config.username });
if (!user) throw new Error(`No GitHub user called ${config.username}`);

const repos = user.repositories.nodes;
const languageSizes = new Map();
const languageColors = new Map(); // GitHub's official colour for each language
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    languageSizes.set(edge.node.name, (languageSizes.get(edge.node.name) ?? 0) + edge.size);
    if (edge.node.color) languageColors.set(edge.node.name, edge.node.color);
  }
}

const calendar = user.contributionsCollection.contributionCalendar;
const calendarDays = days(calendar).map((day) => ({
  date: day.date,
  count: day.contributionCount,
  level: LEVELS[day.contributionLevel] ?? 0,
}));

// Every day since the account was made, for the longest and current streaks.
const history = new Map();
const firstYear = new Date(user.createdAt).getUTCFullYear();
const thisYear = new Date().getUTCFullYear();
for (let year = firstYear; year <= thisYear; year++) {
  const from = new Date(Date.UTC(year, 0, 1)).toISOString();
  const to = new Date(Math.min(Date.UTC(year, 11, 31, 23, 59, 59), Date.now())).toISOString();
  const data = await graphql(YEAR, { login: config.username, from, to });
  for (const day of days(data.user.contributionsCollection.contributionCalendar)) {
    history.set(day.date, day.contributionCount);
  }
}
for (const day of calendarDays) history.set(day.date, day.count);

const result = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  name: user.name,
  createdAt: user.createdAt,
  totals: {
    commits: user.contributionsCollection.totalCommitContributions,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((sum, repo) => sum + repo.stargazerCount, 0),
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount,
    contributions: calendar.totalContributions,
  },
  calendar: calendarDays,
  history: [...history].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count })),
  languages: [...languageSizes]
    .map(([name, size]) => ({ name, size, color: languageColors.get(name) ?? null }))
    .sort((a, b) => b.size - a.size),
  // The repos pinned on the profile, for the project cards.
  pinned: user.pinnedItems.nodes.map((repo) => ({
    name: repo.name,
    link: repo.url,
    description: repo.description ?? "",
    language: repo.primaryLanguage?.name ?? "",
    languageColor: repo.primaryLanguage?.color ?? null,
    tags: repo.repositoryTopics.nodes.map((node) => node.topic.name),
  })),
  // Per repo too, so config can leave whole repos out of the languages card.
  repoLanguages: repos.map((repo) => ({
    repo: repo.name,
    languages: repo.languages.edges.map((edge) => ({ name: edge.node.name, size: edge.size, color: edge.node.color })),
  })),
};

await mkdir(new URL("data/", here), { recursive: true });
await writeFile(new URL("data/github.json", here), JSON.stringify(result, null, 2) + "\n");
console.log(
  `Saved data for ${result.login}: ${result.totals.contributions} contributions in the past year, ` +
    `${result.totals.repos} public repos, ${result.languages.length} languages.`,
);
