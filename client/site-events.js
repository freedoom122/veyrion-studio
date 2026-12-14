(function () {
  'use strict';
  var section = document.getElementById('site-events');
  var banner = document.getElementById('site-event-announcement');
  if (!section || !banner) return;

  var api = location.hostname.endsWith('.github.io') ? 'https://veyrion-studio.onrender.com' : '';
  function node(tag, className, value) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (value) el.textContent = value;
    return el;
  }
  function time(value) {
    var date = new Date(value);
    var label = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    var el = node('time', '', label);
    el.dateTime = value;
    return el;
  }
  function link(value) {
    if (!value) return null;
    try {
      var parsed = new URL(value);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
      var el = node('a', 'site-event__link', 'Event details ↗');
      el.href = parsed.href;
      el.rel = 'noopener noreferrer';
      return el;
    } catch (_) { return null; }
  }
  function card(event) {
    var el = node('article', 'site-event-card');
    var schedule = node('p', 'site-event__when');
    schedule.appendChild(time(event.startsAt));
    if (event.endsAt) schedule.append(' – ', time(event.endsAt));
    el.append(node('h3', '', event.title), schedule);
    if (event.location) el.appendChild(node('p', 'site-event__where', event.location));
    if (event.description) el.appendChild(node('p', 'site-event__description', event.description));
    var url = link(event.url);
    if (url) el.appendChild(url);
    return el;
  }
  function announce(event) {
    if (!event) return;
    var dismissal = 'veyrion.eventDismissed.' + event.id + '.' + event.updatedAt;
    try { if (sessionStorage.getItem(dismissal)) return; } catch (_) {}
    var content = node('div', 'site-event-announcement__copy');
    var more = node('a', 'site-event__link', 'See events →');
    more.href = '#site-events';
    content.append(node('span', 'site-event-announcement__label', 'VEYRION / EVENT'), node('strong', '', event.title), more);
    var dismiss = node('button', 'site-event-announcement__close', '×');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Dismiss event announcement');
    dismiss.addEventListener('click', function () {
      banner.hidden = true;
      try { sessionStorage.setItem(dismissal, '1'); } catch (_) {}
      var nextFocus = document.querySelector('.hero__actions a');
      if (nextFocus) nextFocus.focus({ preventScroll: true });
    });
    banner.append(content, dismiss);
    banner.hidden = false;
  }
  fetch(api + '/api/v1/events', { cache: 'no-store', credentials: 'omit' })
    .then(function (response) { if (!response.ok) return null; return response.json(); })
    .then(function (payload) {
      var data = payload && payload.success && payload.data;
      if (!data || !Array.isArray(data.events) || !data.events.length) return;
      var list = section.querySelector('.site-events__grid');
      data.events.forEach(function (event) { list.appendChild(card(event)); });
      section.hidden = false;
      announce(data.announcement);
    })
    .catch(function () {}); // Events are optional; leave the rest of the site unchanged.
})();
