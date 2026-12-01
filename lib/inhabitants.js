// Inhabitant helpers shared by the journal UI and tests.

export const CHANGE_TYPES        = ["Added","Removed","Trimmed","Died","Moved","Fertilized"];
export const REMOVE_CHANGE_TYPES = ["Removed","Died","Moved"];

// Inhabitant matching for auto-sync: a shared catalog species wins; otherwise a
// trimmed, case-insensitive name match, also treating a trailing "s" as the same
// name ("Amano shrimp" / "Amano shrimps"). Rows linked to a *different* species
// never match by name.
export const nameKey = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
export function findInhabitant(list, name, speciesId) {
  if (speciesId) {
    const bySpecies = list.find(i => i.species_id === speciesId);
    if (bySpecies) return bySpecies;
  }
  const key = nameKey(name);
  const candidates = list.filter(i => !(speciesId && i.species_id && i.species_id !== speciesId));
  return candidates.find(i => nameKey(i.name) === key)
      ?? candidates.find(i => { const k = nameKey(i.name); return k + "s" === key || key + "s" === k; });
}

const qtyOf = (v) => parseInt(v) || 1;

/**
 * The inhabitant count change a journal entry implies, or null if none:
 * { name, speciesId, delta } — delta > 0 for additions, < 0 for removals/deaths.
 */
export function entryInhabitantChange(entry) {
  const d = entry?.data || {};
  if (entry?.type === "changes" && d.subject) {
    if (d.changeType === "Added") return { name: d.subject, speciesId: d.speciesId ?? null, delta: qtyOf(d.quantity) };
    if (REMOVE_CHANGE_TYPES.includes(d.changeType)) return { name: d.subject, speciesId: d.speciesId ?? null, delta: -qtyOf(d.quantity) };
  }
  if (entry?.type === "medical" && d.outcome === "Died" && d.fish) {
    return { name: d.fish, speciesId: d.fishSpeciesId ?? null, delta: -qtyOf(d.count) };
  }
  return null;
}

// Newest first: date, then time, then creation order (mirrors the API's ORDER BY).
const newestFirst = (a, b) =>
  (b.date || "").localeCompare(a.date || "") ||
  (b.time || "").localeCompare(a.time || "") ||
  (b.created_at || "").localeCompare(a.created_at || "") ||
  (b.id ?? 0) - (a.id ?? 0);

/**
 * When the current group of each inhabitant has been in the tank continuously,
 * replayed from the journal by entry date (so backdated entries count where they
 * belong, not in the order they were typed). Returns Map<inhabitant id, "YYYY-MM-DD">.
 *
 * Walks the inhabitant's entries newest → oldest, undoing each one from the current
 * count. If undoing an addition leaves nothing, the species was absent just before
 * it, so that addition starts the current group. Otherwise the oldest survivors
 * predate the journal and the stored date_added stands (never later than the
 * oldest entry, since they were already there then). A mixed group whose oldest
 * members are still alive keeps the oldest date — we can't know which one died.
 */
export function inhabitantSinceDates(inhabitants, entries) {
  const byInh = new Map(inhabitants.map(i => [i.id, []]));
  for (const e of entries) {
    const change = entryInhabitantChange(e);
    if (!change) continue;
    const inh = findInhabitant(inhabitants, change.name, change.speciesId);
    if (inh) byInh.get(inh.id).push({ ...e, delta: change.delta });
  }

  const result = new Map();
  for (const inh of inhabitants) {
    const events = byInh.get(inh.id).sort(newestFirst);
    let since = inh.date_added;
    if (inh.count != null && events.length) {
      let count = inh.count;
      let found = null;
      for (const ev of events) {
        if (ev.delta > 0 && count - ev.delta <= 0) { found = ev.date; break; }
        count -= ev.delta;
      }
      if (found) since = found;
      else {
        const oldest = events[events.length - 1].date;
        if (oldest && (!since || oldest < since)) since = oldest;
      }
    }
    result.set(inh.id, since);
  }
  return result;
}
