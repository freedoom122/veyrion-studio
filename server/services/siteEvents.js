'use strict';
const { randomUUID } = require('node:crypto');

const KEY = 'site_events_v1';
const MAX_EVENTS = 100;
const EVENT_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

class EventError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function field(input, key, max, required = false) {
  const value = input[key];
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new EventError(400, key + ' must be ' + (required ? 'non-empty text, up to ' : 'text up to ') + max + ' characters.');
  }
  return value.trim();
}
function iso(input, key, required) {
  const s = field(input, key, 24, required);
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) ||
      !Number.isFinite(Date.parse(s)) || new Date(s).toISOString() !== s) {
    throw new EventError(400, key + ' must be a valid UTC date and time.');
  }
  return s;
}
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new EventError(400, 'Enter a valid event.');
  const title = field(input, 'title', 120, true);
  const description = field(input, 'description', 600);
  const location = field(input, 'location', 120);
  const startsAt = iso(input, 'startsAt', true);
  const endsAt = iso(input, 'endsAt', false);
  if (endsAt && endsAt <= startsAt) throw new EventError(400, 'The end must be after the start.');
  const status = input.status;
  if (status !== 'draft' && status !== 'published') throw new EventError(400, 'Choose Draft or Published.');
  if (typeof input.announce !== 'boolean') throw new EventError(400, 'Choose whether to announce this event.');
  const rawUrl = field(input, 'url', 500);
  let url = '';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.href.length > 500) throw new Error();
      url = parsed.href;
    } catch (_) { throw new EventError(400, 'Use an HTTPS link without credentials.'); }
  }
  return { title, description, location, startsAt, endsAt, url, status, announce: input.announce };
}
function projectPublic(events, now = new Date()) {
  const cutoff = now.toISOString();
  const published = events.filter(e => e.status === 'published' && (e.endsAt || e.startsAt) > cutoff)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
  const view = e => ({ id: e.id, title: e.title, description: e.description, location: e.location,
    startsAt: e.startsAt, endsAt: e.endsAt, url: e.url, updatedAt: e.updatedAt });
  const featured = published.find(e => e.announce);
  return { events: published.map(view), announcement: featured ? view(featured) : null };
}
function eventStore(db) {
  function list() {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY);
    if (!row) return [];
    const result = JSON.parse(row.value);
    if (!Array.isArray(result)) throw new Error('Events are not available.');
    return result;
  }
  function save(events) {
    db.prepare(`INSERT INTO settings (key, value, setting_group, is_public)
      VALUES (?, ?, 'site_events', 0)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, is_public=0, updated_at=datetime('now')`)
      .run(KEY, JSON.stringify(events));
  }
  function put(id, input, now = new Date()) {
    if (id && !EVENT_ID.test(id)) throw new EventError(404, 'Event not found.');
    const clean = validate(input);
    const events = list();
    const index = id ? events.findIndex(e => e.id === id) : -1;
    if (id && index === -1) throw new EventError(404, 'Event not found.');
    if (!id && events.length >= MAX_EVENTS) throw new EventError(400, 'Delete an old event before adding another.');
    const event = { id: id || randomUUID(), ...clean, updatedAt: now.toISOString() };
    if (id) events[index] = event; else events.push(event);
    save(events);
    return event;
  }
  function remove(id) {
    if (!EVENT_ID.test(id)) throw new EventError(404, 'Event not found.');
    const events = list();
    const next = events.filter(e => e.id !== id);
    if (next.length === events.length) throw new EventError(404, 'Event not found.');
    save(next);
  }
  return { list, put, remove };
}
module.exports = { EVENT_ID, EventError, validate, projectPublic, eventStore };
