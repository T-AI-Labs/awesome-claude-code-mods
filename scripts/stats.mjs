import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const API = 'https://api.github.com'
const HISTORY = 'data/history.json'
const DAY = 86_400_000
const KEEP_DAYS = 400

const [outPath = 'results/stats.json'] = process.argv.slice(2)
const mods = JSON.parse(readFileSync('data/mods.json', 'utf8'))
const headers = {
  accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
}

const get = async path => {
  const response = await fetch(`${API}/${path}`, { headers })

  return response.ok ? response.json() : null
}

const repos = new Map()

const repoOf = name => {
  if (!repos.has(name)) repos.set(name, get(`repos/${name}`))

  return repos.get(name)
}

// In a repository with many mods the push date says little, so the date is the last commit touching the mod's folder.
const updatedOf = async mod => {
  const query = mod.path === '.' ? '' : `&path=${encodeURIComponent(mod.path)}`
  const commits = await get(`repos/${mod.repo}/commits?per_page=1${query}`)

  return commits?.[0]?.commit?.committer?.date ?? (await repoOf(mod.repo))?.pushed_at ?? null
}

const fetched = await Promise.all(
  mods.map(async mod => ({ mod, stars: (await repoOf(mod.repo))?.stargazers_count ?? null, updatedAt: await updatedOf(mod) })),
)

// GitHub no longer tells when a star was given, so growth is measured from our own snapshots, one per repository and day.
const today = new Date().toISOString().slice(0, 10)
const history = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, 'utf8')) : {}
const ageOf = day => Math.round((Date.parse(today) - Date.parse(day)) / DAY)

const growthOf = (repo, stars) => {
  const snapshots = (history[repo] ??= {})
  snapshots[today] = stars
  const then = Object.keys(snapshots).filter(day => ageOf(day) >= 5 && ageOf(day) <= 31).sort()[0]

  return then === undefined ? null : { gained: stars - snapshots[then], days: ageOf(then), since: then }
}

const entries = fetched.map(({ mod, stars, updatedAt }) => [
  mod.id,
  { stars, growth: stars === null ? null : growthOf(mod.repo, stars), updatedAt },
])

for (const snapshots of Object.values(history)) {
  for (const day of Object.keys(snapshots)) if (ageOf(day) > KEEP_DAYS) delete snapshots[day]
}

const sortedHistory = Object.keys(history)
  .sort((a, b) => a.localeCompare(b))
  .map(repo => `  ${JSON.stringify(repo)}: ${JSON.stringify(Object.fromEntries(Object.entries(history[repo]).sort()))}`)

writeFileSync(HISTORY, `{\n${sortedHistory.join(',\n')}\n}\n`)

mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, `${JSON.stringify({ fetchedAt: new Date().toISOString(), mods: Object.fromEntries(entries) }, null, 2)}\n`)
console.log(`${entries.filter(([, one]) => one.stars !== null).length} of ${entries.length} mods with stars`)
