import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const [candidatesPath = 'results/candidates.json', testedPath = 'results/tested.json', summaryPath = 'results/pin.md'] = process.argv.slice(2)
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))

const mods = readJson('data/mods.json')
const candidates = new Map(readJson(candidatesPath).map(mod => [mod.id, mod]))
const { mods: tested } = readJson(testedPath)
const short = sha => `\`${sha.slice(0, 7)}\``

const pinned = []
const failed = []

// Only the pin moves: a tagline or image choice changed on main since the bump keeps its new value.
const next = mods.map(mod => {
  const candidate = candidates.get(mod.id)

  if (candidate === undefined || candidate.commit === mod.commit) return mod

  if (!(tested[mod.id]?.validated && tested[mod.id]?.tested)) {
    failed.push(`**${mod.name}** fails at ${short(candidate.commit)}, so it stays on ${short(mod.commit)}.`)

    return mod
  }

  pinned.push(`**${mod.name}**: ${short(mod.commit)} → ${short(candidate.commit)}`)

  return { ...mod, commit: candidate.commit, images: candidate.images }
})

writeFileSync('data/mods.json', `${JSON.stringify(next, null, 2)}\n`)

const summary = [
  pinned.length === 0 ? 'No mod passed its tests at a newer commit.' : `### Pinned to their newest commit\n\n${pinned.map(line => `- ${line}`).join('\n')}`,
  ...(failed.length === 0 ? [] : ['', `### Failed their tests\n\n${failed.map(line => `- ${line}`).join('\n')}`]),
].join('\n')

mkdirSync(dirname(summaryPath), { recursive: true })
writeFileSync(summaryPath, `${summary}\n`)
console.log(`${pinned.length} mods pinned to a newer commit, ${failed.length} failed their tests`)
