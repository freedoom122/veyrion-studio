(function () {
  'use strict';
  function el(tag, attrs, value) {
    var node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(function (entry) { node.setAttribute(entry[0], entry[1]); });
    if (value) node.textContent = value;
    return node;
  }
  function section(tag, className, value) { return el(tag, className ? { class: className } : {}, value); }
  function localInput(value) {
    if (!value) return '';
    var date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  function formatDate(value) {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  }
  function stamp(value) { return value ? new Date(value).toISOString() : ''; }

  async function render(container, api, setTitle) {
    setTitle('Events');
    var records = await api('/events');
    if (!Array.isArray(records)) throw new Error('Events are temporarily unavailable.');
    if (document.querySelector('[data-page="events"].active') == null) return;

    var body = section('div', 'event-admin');
    var intro = section('header', 'event-admin__intro');
    intro.append(section('h2', '', 'Events & announcements'),
      section('p', 'event-admin__muted', 'Published upcoming events appear on the homepage. The nearest published event marked for announcement gets a compact welcome card.'));
    var grid = section('div', 'event-admin__grid');
    var form = el('form', { class: 'panel event-admin__editor' });
    var editorTitle = section('h3', '', 'New event');
    var entryList = section('div', 'panel event-admin__records');
    var recordsTitle = section('h3', '', 'Manage events');
    var list = section('div', 'event-admin__list');
    var notice = el('p', { class: 'event-admin__status', role: 'status', 'aria-live': 'polite' });
    var inputs = {};
    var editing = null;

    function field(name, label, element, attributes) {
      var row = section('label', 'event-admin__field');
      row.appendChild(section('span', '', label));
      var input = el(element, Object.assign({ name: name }, attributes));
      row.appendChild(input);
      inputs[name] = input;
      return row;
    }
    function feedback(value, isError) {
      notice.textContent = value;
      notice.classList.toggle('event-admin__status--error', Boolean(isError));
    }
    var title = field('title', 'Title', 'input', { type: 'text', maxlength: '120', required: '', placeholder: 'Example: Studio open day' });
    var description = field('description', 'Description (optional)', 'textarea', { maxlength: '600', rows: '3' });
    var place = field('location', 'Location (optional)', 'input', { type: 'text', maxlength: '120' });
    var url = field('url', 'HTTPS link (optional)', 'input', { type: 'url', maxlength: '500', placeholder: 'https://' });
    var dates = section('div', 'event-admin__dates');
    dates.append(field('startsAt', 'Starts', 'input', { type: 'datetime-local', required: '' }),
      field('endsAt', 'Ends (optional)', 'input', { type: 'datetime-local' }));
    var timing = section('p', 'event-admin__muted', 'Times use your browser’s local timezone. Events without an end are removed when they start; set an end to keep an event visible while it is happening.');
    var status = field('status', 'Visibility', 'select', {});
    inputs.status.append(el('option', { value: 'draft' }, 'Draft'), el('option', { value: 'published' }, 'Published'));
    var toggle = el('label', { class: 'event-admin__toggle' });
    inputs.announce = el('input', { type: 'checkbox', name: 'announce' });
    toggle.append(inputs.announce, section('span', '', 'Show a compact homepage announcement'));
    var controls = section('div', 'event-admin__controls');
    var save = el('button', { type: 'submit', class: 'primary-btn' }, 'Save event');
    var cancel = el('button', { type: 'button', class: 'ghost-btn' }, 'New event');
    controls.append(save, cancel);
    form.append(editorTitle, title, description, place, url, dates, timing, status, toggle, controls, notice);
    entryList.append(recordsTitle, list);
    grid.append(form, entryList);
    body.append(intro, grid);
    container.replaceChildren(body);

    function edit(event) {
      editing = event ? event.id : null;
      form.reset();
      editorTitle.textContent = event ? 'Edit event' : 'New event';
      if (event) {
        ['title', 'description', 'location', 'url', 'status'].forEach(function (key) { inputs[key].value = event[key] || ''; });
        inputs.startsAt.value = localInput(event.startsAt);
        inputs.endsAt.value = localInput(event.endsAt);
        inputs.announce.checked = event.announce;
      }
    }
    function draw() {
      list.replaceChildren();
      if (!records.length) {
        list.appendChild(section('p', 'event-admin__muted', 'No events yet. Create a draft to get started.'));
        return;
      }
      records.slice().sort(function (a, b) { return b.startsAt.localeCompare(a.startsAt); }).forEach(function (event) {
        var item = section('article', 'event-admin__item');
        var detail = section('div');
        var state = event.status === 'draft' ? 'Draft' : ((event.endsAt || event.startsAt) <= new Date().toISOString() ? 'Published · Ended' : 'Published');
        if (event.announce) state += ' · Announcement enabled';
        detail.append(section('strong', '', event.title), section('p', 'event-admin__muted', state + ' · ' + formatDate(event.startsAt)));
        var actions = section('div', 'event-admin__controls');
        var editBtn = el('button', { type: 'button', class: 'ghost-btn' }, 'Edit');
        var del = el('button', { type: 'button', class: 'ghost-btn', 'aria-label': 'Delete ' + event.title }, 'Delete');
        editBtn.addEventListener('click', function () { feedback(''); edit(event); inputs.title.focus(); });
        del.addEventListener('click', async function () {
          if (!window.confirm('Delete this event? It will disappear from the homepage.')) return;
          del.disabled = true;
          try {
            await api('/events/' + encodeURIComponent(event.id), { method: 'DELETE' });
            records = records.filter(function (candidate) { return candidate.id !== event.id; });
            if (editing === event.id) edit(null);
            draw();
            feedback('Event deleted.');
          } catch (error) {
            feedback(error.message || 'The event was not deleted.', true);
            del.disabled = false;
          }
        });
        actions.append(editBtn, del);
        item.append(detail, actions);
        list.appendChild(item);
      });
    }
    cancel.addEventListener('click', function () { feedback(''); edit(null); inputs.title.focus(); });
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      cancel.disabled = true;
      feedback('');
      try {
        var id = editing;
        var data = {
          title: inputs.title.value, description: inputs.description.value, location: inputs.location.value,
          startsAt: stamp(inputs.startsAt.value), endsAt: stamp(inputs.endsAt.value), url: inputs.url.value,
          status: inputs.status.value, announce: inputs.announce.checked
        };
        var result = await api('/events' + (id ? '/' + encodeURIComponent(id) : ''), {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(data)
        });
        records = records.filter(function (candidate) { return candidate.id !== result.id; }).concat(result);
        edit(result);
        draw();
        feedback(result.status === 'draft' ? 'Draft saved.' : 'Published event saved.');
      } catch (error) { feedback(error.message || 'The event was not saved.', true); }
      finally { save.disabled = false; cancel.disabled = false; }
    });
    draw();
  }
  window.VeyrionAdminEvents = { render: render };
})();
