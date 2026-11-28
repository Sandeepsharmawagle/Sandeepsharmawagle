// Draws the "Contribution Overview" and "Languages" cards for the profile README from real
// GitHub data (GraphQL API), in the same black-and-gold theme as the rest of the profile.
// Run by .github/workflows/profile-3d.yml; writes assets/overview.svg and assets/languages.svg.
//
// Languages: every commit since the account was created, in every repository the token can
// see (yours, organisations', and repos you collaborate on), split across that repository's
// languages by code size. A repo that is 70% TypeScript and 30% C# gives 70% of your commits
// there to TypeScript and 30% to C#.

import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const THEME = {
  bg: "#0D0D0D",
  border: "#D4AF37",
  title: "#D4AF37",
  value: "#F5F0E1",
  label: "#A89F8A",
  muted: "#6F685A",
  rule: "#262626",
  track: "#1C1C1C",
};

// Metallic palette by rank, so colours never clash with the theme. The last one is "Other".
const PALETTE = ["#D4AF37", "#E8D9A8", "#B08D57", "#F5F0E1", "#C9A27E", "#8A6A1F", "#DCC48E", "#8C8C8C"];

// Both cards share one height so they line up side by side in the README.
const CARD_HEIGHT = 246;

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif";

const QUERY = `
query ($login: String!) {
  user(login: $login) {
    createdAt
    repositories(ownerAffiliations: OWNER, isFork: false, first: 100) { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalRepositoriesWithContributedCommits
      contributionCalendar { totalContributions }
    }
  }
}`;

// One window of at most a year (the API's limit); main() walks the windows back to the
// account's creation.
const COMMITS_QUERY = `
query ($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) {
        contributions { totalCount }
        repository {
          nameWithOwner
          languages(first: 15, orderBy: { field: SIZE, direction: DESC }) {
            totalSize
            edges { size node { name } }
          }
        }
      }
    }
  }
}`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const num = (n) => Number(n || 0).toLocaleString("en-IN");
const pct = (n) => (n < 0.1 ? "<0.1%" : `${n.toFixed(1)}%`);

function updatedOn(date = new Date()) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

function frame(width, height, title, subtitle, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <style>
    .in { opacity: 0; animation: fade 0.7s ease-out forwards; }
    @keyframes fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @media (prefers-reduced-motion: reduce) { .in { animation: none; opacity: 1; } .bar { animation: none !important; } }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${THEME.bg}" stroke="${THEME.border}" stroke-opacity="0.6"/>
  <text x="28" y="40" font-family="${SERIF}" font-size="19" fill="${THEME.title}">${esc(title)}</text>
  <text x="28" y="60" font-family="${SANS}" font-size="11" fill="${THEME.muted}" letter-spacing="0.4">${esc(subtitle).replace(/·/g, "&#183;")}</text>
  <line x1="28" y1="76" x2="${width - 28}" y2="76" stroke="${THEME.rule}"/>
${body}
</svg>
`;
}

export function overviewCard(stats, date = new Date()) {
  const items = [
    ["Contributions", stats.contributions],
    ["Commits", stats.commits],
    ["Pull requests", stats.pullRequests],
    ["Code reviews", stats.reviews],
    ["Repos contributed to", stats.reposContributed],
    ["Repos owned", stats.repositories],
  ];
  const cols = [28, 178, 328];
  const rows = [128, 196];
  const body = items
    .map(([label, value], i) => {
      const x = cols[i % 3];
      const y = rows[Math.floor(i / 3)];
      const delay = (0.08 * i).toFixed(2);
      return `  <g class="in" style="animation-delay:${delay}s">
    <text x="${x}" y="${y}" font-family="${SANS}" font-size="26" font-weight="600" fill="${THEME.value}">${num(value)}</text>
    <text x="${x}" y="${y + 18}" font-family="${SANS}" font-size="10.5" fill="${THEME.label}" letter-spacing="1.1">${esc(label.toUpperCase())}</text>
  </g>`;
    })
    .join("\n");
  return frame(480, CARD_HEIGHT, "Contribution Overview", `Last 12 months · updated ${updatedOn(date)}`, body);
}

const ROWS = 4;

export function languagesCard(languages, date = new Date(), since = "") {
  const width = 480;
  const height = CARD_HEIGHT;
  const barX = 28;
  const barW = width - 56;
  let body;
  if (languages.length === 0) {
    body = `  <text x="28" y="120" font-family="${SANS}" font-size="13" fill="${THEME.label}">No commit data yet.</text>`;
  } else {
    let x = barX;
    const segments = languages
      .map((l, i) => {
        const w = i === languages.length - 1 ? barX + barW - x : Math.max(2, (l.share / 100) * barW);
        const seg = `<rect x="${x.toFixed(2)}" y="92" width="${w.toFixed(2)}" height="10" fill="${l.color}"/>`;
        x += w;
        return seg;
      })
      .join("");
    const list = languages
      .map((l, i) => {
        const col = i < ROWS ? 0 : 1;
        const row = i % ROWS;
        const lx = col === 0 ? 28 : 256;
        const rx = col === 0 ? 224 : 452;
        const y = 136 + row * 26;
        const delay = (0.1 + 0.07 * i).toFixed(2);
        return `  <g class="in" style="animation-delay:${delay}s">
    <circle cx="${lx + 5}" cy="${y - 4}" r="5" fill="${l.color}"/>
    <text x="${lx + 18}" y="${y}" font-family="${SANS}" font-size="13" fill="${THEME.value}">${esc(l.name)}</text>
    <text x="${rx}" y="${y}" font-family="${SANS}" font-size="12" fill="${THEME.label}" text-anchor="end">${pct(l.share)}</text>
  </g>`;
      })
      .join("\n");
    body = `  <defs><clipPath id="bar"><rect x="${barX}" y="92" width="${barW}" height="10" rx="5"/></clipPath></defs>
  <rect x="${barX}" y="92" width="${barW}" height="10" rx="5" fill="${THEME.track}"/>
  <g clip-path="url(#bar)"><g class="bar" style="transform-origin:${barX}px 0;animation:grow 1s cubic-bezier(.2,.8,.2,1) forwards">${segments}</g></g>
${list}`;
  }
  const span = since ? `since ${since}` : "all time";
  return frame(width, height, "Languages I Commit In", `By commits, weighted by code · ${span} · updated ${updatedOn(date)}`, body);
}

/**
 * Commits per language -> top 7 plus "Other", shares adding up to 100. Each repository's
 * commits are split across its languages by code size.
 */
export function rankLanguages(byRepo) {
  const totals = new Map();
  for (const r of byRepo) {
    const count = r.contributions?.totalCount || 0;
    const langs = r.repository?.languages;
    if (count <= 0 || !langs?.totalSize) continue;
    for (const e of langs.edges || []) {
      if (!e?.node?.name || !e.size) continue;
      totals.set(e.node.name, (totals.get(e.node.name) || 0) + (count * e.size) / langs.totalSize);
    }
  }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  if (sum === 0) return [];
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 7);
  const rest = sorted.slice(7).reduce((a, [, c]) => a + c, 0);
  if (rest > 0) top.push(["Other", rest]);
  return top.map(([name, count], i) => ({
    name,
    share: (count / sum) * 100,
    color: name === "Other" ? PALETTE[PALETTE.length - 1] : PALETTE[i],
  }));
}

async function main() {
  const login = process.env.USERNAME;
  const token = process.env.GITHUB_TOKEN;
  if (!login || !token) throw new Error("USERNAME and GITHUB_TOKEN are required");

  const gql = async (query, variables) => {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
      body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (!res.ok || json.errors || !json.data?.user) {
      throw new Error(`GitHub API error: ${JSON.stringify(json.errors || json)}`);
    }
    return json.data.user;
  };

  const user = await gql(QUERY, { login });
  const c = user.contributionsCollection;
  const stats = {
    contributions: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    pullRequests: c.totalPullRequestContributions,
    reviews: c.totalPullRequestReviewContributions,
    reposContributed: c.totalRepositoriesWithContributedCommits,
    repositories: user.repositories.totalCount,
  };

  // Every commit since the account was created, one year-long window at a time.
  const byRepo = new Map();
  const start = new Date(user.createdAt);
  const YEAR = 365 * 24 * 60 * 60 * 1000;
  for (let to = new Date(); to > start; ) {
    const from = new Date(Math.max(start.getTime(), to.getTime() - YEAR));
    const window = await gql(COMMITS_QUERY, { login, from: from.toISOString(), to: to.toISOString() });
    for (const r of window.contributionsCollection.commitContributionsByRepository) {
      const key = r.repository.nameWithOwner;
      const prev = byRepo.get(key);
      if (prev) prev.contributions.totalCount += r.contributions.totalCount;
      else byRepo.set(key, { repository: r.repository, contributions: { totalCount: r.contributions.totalCount } });
    }
    to = from;
  }
  const languages = rankLanguages([...byRepo.values()]);
  const since = start.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

  mkdirSync("assets", { recursive: true });
  writeFileSync("assets/overview.svg", overviewCard(stats));
  writeFileSync("assets/languages.svg", languagesCard(languages, new Date(), since));
  console.log("Repositories counted:", [...byRepo.entries()].map(([k, v]) => `${k} (${v.contributions.totalCount})`).join(", "));
  console.log("Languages:", languages.map((l) => `${l.name} ${pct(l.share)}`).join(", "));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
