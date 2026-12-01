import { test } from "node:test";
import assert from "node:assert/strict";
import { inhabitantSinceDates, entryInhabitantChange } from "../lib/inhabitants.js";

let nextId = 1;
const change = (date, changeType, subject, quantity, created_at = "2026-01-01 00:00:00") =>
  ({ id: nextId++, type: "changes", date, time: "12:00", created_at, data: { changeType, subject, quantity } });
const since = (inh, entries) => inhabitantSinceDates([inh], entries).get(inh.id);

test("backdated death entered after a new addition resets the date", () => {
  // The real-world case: original Otto (2022) died 9/1, logged *after* adding 2 new ones.
  const inh = { id: 1, name: "Otocinclus", count: 2, date_added: "2022-04-15" };
  const entries = [
    change("2022-04-15", "Added", "Otocinclus", "1", "2026-02-21 05:50:11"),
    change("2026-12-01", "Added", "Otocinclus", "2", "2026-12-01 20:44:56"),
    change("2026-09-01", "Died", "Otocinclus", "1", "2026-12-01 20:46:02"),
  ];
  assert.equal(since(inh, entries), "2026-12-01");
});

test("survivors from the original group keep the original date", () => {
  const inh = { id: 1, name: "Otocinclus", count: 3, date_added: "2022-04-15" };
  const entries = [
    change("2022-04-15", "Added", "Otocinclus", "2"),
    change("2026-09-01", "Died", "Otocinclus", "1"),
    change("2026-12-01", "Added", "Otocinclus", "2"),
  ];
  assert.equal(since(inh, entries), "2022-04-15");
});

test("no journal entries: stored date stands", () => {
  const inh = { id: 1, name: "Neon tetra", count: 6, date_added: "2024-03-02" };
  assert.equal(since(inh, []), "2024-03-02");
});

test("unknown count: stored date stands", () => {
  const inh = { id: 1, name: "Java fern", count: null, date_added: "2024-03-02" };
  assert.equal(since(inh, [change("2025-01-01", "Added", "Java fern", "")]), "2024-03-02");
});

test("fish that predate the journal are no newer than its oldest entry", () => {
  const inh = { id: 1, name: "Neon tetra", count: 5, date_added: "2025-06-01" };
  assert.equal(since(inh, [change("2024-01-10", "Died", "Neon tetra", "1")]), "2024-01-10");
});

test("medical deaths and plural names count", () => {
  const inh = { id: 1, name: "Amano shrimp", count: 2, date_added: "2023-01-01" };
  const entries = [
    change("2023-01-01", "Added", "Amano shrimp", "3"),
    { id: nextId++, type: "medical", date: "2025-05-01", time: "09:00", data: { fish: "Amano shrimps", outcome: "Died", count: "3" } },
    change("2025-06-01", "Added", "Amano shrimps", "2"),
  ];
  assert.equal(since(inh, entries), "2025-06-01");
});

test("other species' entries are ignored", () => {
  const a = { id: 1, name: "Otocinclus", count: 1, date_added: "2022-04-15" };
  const b = { id: 2, name: "Neon tetra", count: 2, date_added: "2026-11-01" };
  const entries = [change("2026-11-01", "Added", "Neon tetra", "2"), change("2022-04-15", "Added", "Otocinclus", "1")];
  const m = inhabitantSinceDates([a, b], entries);
  assert.equal(m.get(1), "2022-04-15");
  assert.equal(m.get(2), "2026-11-01");
});

test("entryInhabitantChange", () => {
  assert.deepEqual(entryInhabitantChange(change("2026-01-01", "Added", "Otto", "")), { name: "Otto", speciesId: null, delta: 1 });
  assert.deepEqual(entryInhabitantChange(change("2026-01-01", "Moved", "Otto", "2")), { name: "Otto", speciesId: null, delta: -2 });
  assert.equal(entryInhabitantChange(change("2026-01-01", "Trimmed", "Rotala", "")), null);
  assert.equal(entryInhabitantChange({ type: "observations", data: {} }), null);
});
