import { db } from '../db';
import { getSetting, setSetting } from '../repo';
import { cleanName, FORZA } from './rules';

/**
 * Which exercise of the database each entry of the thresholds file is. The name is looked up once and
 * then the id is kept, so renaming an exercise changes nothing and a new one with the old name does not
 * take its place. Only identical names are linked: anything similar is left to the user.
 */
export type Link = { spec: string; alias: string };
type Stored = { claimed: Record<string, number>; map: Record<string, Link | null> };
const KEY = 'strength.links';

function read(): Stored {
  try {
    const saved = JSON.parse(getSetting(KEY) ?? '') as Stored;
    if (saved && typeof saved.claimed === 'object' && typeof saved.map === 'object') return saved;
  } catch {
    // first time, or a damaged local setting
  }
  return { claimed: {}, map: {} };
}
const NAMES = [...FORZA.specs.values()].flatMap((s) => [s.name, ...s.aliases].map((n) => ({ name: cleanName(n), alias: n, spec: s.id })));

/** Links the exercises that are new since the last time. Writes only when something changes. */
export function syncLinks() {
  const stored = read();
  const rows = db.getAllSync<{ id: number; name: string }>('SELECT id, name FROM exercises');
  const alive = new Set(rows.map((r) => r.id));
  const byName = new Map(rows.map((r) => [cleanName(r.name), r.id]));
  let changed = false;
  for (const [name, id] of Object.entries(stored.claimed))
    if (!alive.has(id)) {
      delete stored.claimed[name];
      changed = true;
    }
  for (const id of Object.keys(stored.map))
    if (!alive.has(Number(id))) {
      delete stored.map[id];
      changed = true;
    }
  for (const n of NAMES) {
    const id = byName.get(n.name);
    if (id == null || n.name in stored.claimed) continue;
    stored.claimed[n.name] = id;
    if (!(id in stored.map)) stored.map[id] = { spec: n.spec, alias: n.alias };
    changed = true;
  }
  if (changed) setSetting(KEY, JSON.stringify(stored));
}
export function getLinks(): Map<number, Link> {
  const links = new Map<number, Link>();
  for (const [id, link] of Object.entries(read().map)) if (link && FORZA.specs.has(link.spec)) links.set(Number(id), link);
  return links;
}
/** The user's own choice; null leaves the exercise out. */
export function setLink(exercise: number, spec: string | null) {
  const stored = read();
  stored.map[exercise] = spec ? { spec, alias: FORZA.specs.get(spec)!.name } : null;
  setSetting(KEY, JSON.stringify(stored));
}
