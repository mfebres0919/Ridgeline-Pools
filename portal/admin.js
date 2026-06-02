document.addEventListener('DOMContentLoaded', async () => {

  // ============================================================
  // AUTH + ADMIN GUARD
  // ============================================================
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { window.location.href = 'login.html'; return; }

  // Ask the database whether this user is an admin (SECURITY DEFINER fn)
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (!isAdmin) {
    // A regular client somehow reached the admin page — send them to their dashboard
    window.location.href = 'dashboard.html';
    return;
  }

  const adminId = session.user.id;
  document.getElementById('js-admin-email').textContent = session.user.email;

  // ============================================================
  // ELEMENT REFS
  // ============================================================
  const clientListEl  = document.getElementById('js-client-list');
  const clientCountEl = document.getElementById('js-client-count');
  const editorEmpty   = document.getElementById('js-editor-empty');
  const editor        = document.getElementById('js-editor');
  const editorClient  = document.getElementById('js-editor-client');
  const editorEmail   = document.getElementById('js-editor-email');
  const editorAlert   = document.getElementById('js-editor-alert');
  const editorSuccess = document.getElementById('js-editor-success');
  const saveState     = document.getElementById('js-save-state');
  const saveBtn       = document.getElementById('js-save-btn');
  const deleteBtn     = document.getElementById('js-delete-btn');

  const f = {
    name:       document.getElementById('f-project-name'),
    status:     document.getElementById('f-status'),
    phase:      document.getElementById('f-phase'),
    completion: document.getElementById('f-completion'),
    pm:         document.getElementById('f-pm'),
  };
  const timelineRows = document.getElementById('js-timeline-rows');
  const notesRows    = document.getElementById('js-notes-rows');
  const photosRows   = document.getElementById('js-photos-rows');

  // ============================================================
  // LOGOUT
  // ============================================================
  document.getElementById('js-logout-btn').addEventListener('click', async () => {
    await sb.auth.signOut();
    window.location.href = 'login.html';
  });

  // ============================================================
  // STATE
  // ============================================================
  let clients = [];
  let projectsByClient = {};
  let selectedClientId = null;
  let currentProjectId = null;

  // ============================================================
  // LOAD CLIENTS + THEIR PROJECTS
  // ============================================================
  await loadClients();

  async function loadClients() {
    const [profilesRes, projectsRes] = await Promise.all([
      sb.from('profiles').select('*').order('created_at', { ascending: true }),
      sb.from('projects').select('*'),
    ]);

    if (profilesRes.error || projectsRes.error) {
      const err = profilesRes.error || projectsRes.error;
      clientListEl.innerHTML = `<p class="muted">Couldn’t load clients: ${escapeHtml(err.message)}</p>`;
      return;
    }

    // Everyone except the admin themselves
    clients = (profilesRes.data || []).filter(p => p.id !== adminId);

    projectsByClient = {};
    (projectsRes.data || []).forEach(pr => { projectsByClient[pr.client_id] = pr; });

    renderClientList();
  }

  function renderClientList() {
    clientCountEl.textContent = String(clients.length);

    if (!clients.length) {
      clientListEl.innerHTML = `<p class="muted">No clients have signed up yet.</p>`;
      return;
    }

    clientListEl.innerHTML = clients.map(c => {
      const proj  = projectsByClient[c.id];
      const name  = displayName(c);
      const badge = proj
        ? `<span class="pill pill--${statusClass(proj.status)}">${escapeHtml(proj.status || 'Project')}</span>`
        : `<span class="pill pill--none">No project</span>`;
      return `
        <button type="button" class="client-item ${c.id === selectedClientId ? 'is-active' : ''}" data-id="${c.id}">
          <span class="client-item__name">${escapeHtml(name)}</span>
          <span class="client-item__email">${escapeHtml(c.email)}</span>
          ${badge}
        </button>`;
    }).join('');

    clientListEl.querySelectorAll('.client-item').forEach(btn => {
      btn.addEventListener('click', () => selectClient(btn.dataset.id));
    });
  }

  // ============================================================
  // SELECT A CLIENT → LOAD THEIR PROJECT INTO THE FORM
  // ============================================================
  function selectClient(id) {
    selectedClientId = id;
    const client = clients.find(c => c.id === id);
    const proj   = projectsByClient[id] || null;
    currentProjectId = proj?.id || null;

    renderClientList(); // refresh active highlight

    editorEmpty.hidden = true;
    editor.hidden = false;
    hideAlert();
    hideSuccess();

    editorClient.textContent = displayName(client);
    editorEmail.textContent  = client.email;
    deleteBtn.hidden = !proj;

    f.name.value       = proj?.project_name    || '';
    f.status.value     = proj?.status          || 'Not Started';
    f.phase.value      = proj?.phase           || '';
    f.completion.value = proj?.est_completion  || '';
    f.pm.value         = proj?.project_manager || '';

    renderRepeater('timeline', proj?.timeline || []);
    renderRepeater('note',     proj?.notes    || []);
    renderRepeater('photo',    proj?.photos   || []);

    docsPanel.hidden = false;
    loadDocuments(id);
  }

  // ============================================================
  // REPEATER ROWS (timeline / notes / photos)
  // ============================================================
  function containerFor(type) {
    return type === 'timeline' ? timelineRows : type === 'note' ? notesRows : photosRows;
  }

  function renderRepeater(type, items) {
    const container = containerFor(type);
    container.innerHTML = '';
    items.forEach(item => container.appendChild(makeRow(type, item)));
  }

  function makeRow(type, item = {}) {
    const row = document.createElement('div');
    row.className = 'rep-row';

    if (type === 'timeline') {
      row.innerHTML = `
        <input class="rep-name" type="text" placeholder="Phase name" value="${attr(item.name)}" />
        <input class="rep-date" type="text" placeholder="Date label (e.g. May 20 – Jun 6)" value="${attr(item.date_label)}" />
        <select class="rep-status">
          ${['pending','active','complete'].map(s =>
            `<option value="${s}" ${item.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>`;
    } else if (type === 'note') {
      row.innerHTML = `
        <input class="rep-date" type="text" placeholder="Date (e.g. ${todayLabel()})" value="${attr(item.date || todayLabel())}" />
        <textarea class="rep-text" rows="2" placeholder="Update text…">${escapeHtml(item.text || '')}</textarea>`;
    } else {
      row.innerHTML = `
        <img class="rep-thumb" src="${attr(item.url)}" alt="" />
        <input type="hidden" class="rep-url" value="${attr(item.url)}" />
        <input class="rep-caption" type="text" placeholder="Caption (e.g. Excavation Day 1)" value="${attr(item.caption)}" />`;
    }

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'rep-remove';
    rm.setAttribute('aria-label', 'Remove row');
    rm.textContent = '✕';
    rm.addEventListener('click', () => row.remove());
    row.appendChild(rm);

    return row;
  }

  document.querySelectorAll('[data-add]').forEach(btn => {
    btn.addEventListener('click', () => {
      containerFor(btn.dataset.add).appendChild(makeRow(btn.dataset.add));
    });
  });

  // ============================================================
  // PHOTO UPLOAD → Supabase Storage (bucket: project-photos)
  // ============================================================
  const photoFile   = document.getElementById('js-photo-file');
  const photoUpload  = document.getElementById('js-photo-upload');
  const photoHint    = document.getElementById('js-photo-hint');

  if (photoUpload && photoFile) {
    photoUpload.addEventListener('click', () => {
      if (!selectedClientId) return;
      photoFile.click();
    });

    photoFile.addEventListener('change', async () => {
      const files = [...photoFile.files];
      photoFile.value = ''; // reset so the same file can be picked again later
      if (!files.length || !selectedClientId) return;

      photoUpload.disabled = true;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        showHint(`Uploading ${i + 1} of ${files.length}…`);

        // Unique path keeps filenames from colliding: <clientId>/<random>.<ext>
        const ext  = (file.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `${selectedClientId}/${crypto.randomUUID()}.${ext}`;

        const { error: upErr } = await sb.storage
          .from('project-photos')
          .upload(path, file, { cacheControl: '3600', upsert: false });

        if (upErr) {
          showAlert(`Upload failed: ${upErr.message}`);
          continue;
        }

        // Public bucket → a permanent URL the client dashboard can load
        const { data } = sb.storage.from('project-photos').getPublicUrl(path);
        photosRows.appendChild(makeRow('photo', { url: data.publicUrl, caption: '' }));
      }

      photoUpload.disabled = false;
      showHint('Uploaded ✓ — add captions, then hit “Save changes”.', true);
    });
  }

  function showHint(msg, autoClear) {
    if (!photoHint) return;
    photoHint.textContent = msg;
    photoHint.hidden = false;
    if (autoClear) setTimeout(() => { photoHint.hidden = true; }, 4000);
  }

  // ============================================================
  // DOCUMENTS & RESOURCES (separate `documents` table — saves instantly)
  // ============================================================
  const docsPanel  = document.getElementById('js-docs-panel');
  const docsListEl  = document.getElementById('js-docs-list');
  const docFile     = document.getElementById('js-doc-file');
  const docUpload   = document.getElementById('js-doc-upload');
  const docAddLink  = document.getElementById('js-doc-addlink');
  const docShared   = document.getElementById('js-doc-shared');
  const docHint     = document.getElementById('js-doc-hint');

  async function loadDocuments(clientId) {
    docsListEl.innerHTML = '<p class="muted">Loading…</p>';
    // This client's own documents + anything shared with everyone (client_id is null)
    const { data, error } = await sb
      .from('documents')
      .select('*')
      .or(`client_id.eq.${clientId},client_id.is.null`)
      .order('created_at', { ascending: true });

    if (error) { docsListEl.innerHTML = `<p class="muted">Couldn’t load documents: ${escapeHtml(error.message)}</p>`; return; }
    renderDocs(data || []);
  }

  function renderDocs(docs) {
    if (!docs.length) {
      docsListEl.innerHTML = '<p class="muted">No documents yet. Upload a file or add a link below.</p>';
      return;
    }
    docsListEl.innerHTML = docs.map(d => {
      const shared = d.client_id === null ? '<span class="doc-tag doc-tag--shared">Shared</span>' : '';
      const kind   = d.kind === 'link' ? '🔗' : '📄';
      return `
        <div class="doc-row">
          <span class="doc-kind" aria-hidden="true">${kind}</span>
          <span class="doc-meta">
            <span class="doc-title">${escapeHtml(d.title)}</span>
            <span class="doc-sub">${escapeHtml(d.category || '')} ${shared}</span>
          </span>
          <button type="button" class="rep-remove" data-del="${d.id}" data-path="${attr(d.file_path || '')}" aria-label="Remove">✕</button>
        </div>`;
    }).join('');

    docsListEl.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => deleteDoc(btn.dataset.del, btn.dataset.path));
    });
  }

  // ---- Upload a file ----
  if (docUpload && docFile) {
    docUpload.addEventListener('click', () => { if (selectedClientId) docFile.click(); });

    docFile.addEventListener('change', async () => {
      const file = docFile.files[0];
      docFile.value = '';
      if (!file || !selectedClientId) return;

      docUpload.disabled = true;
      showDocHint(`Uploading “${file.name}”…`);

      const shared = docShared.checked;
      const folder = shared ? 'global' : selectedClientId;
      const ext    = (file.name.split('.').pop() || 'bin').toLowerCase();
      const path   = `${folder}/${crypto.randomUUID()}.${ext}`;

      const { error: upErr } = await sb.storage.from('documents').upload(path, file);
      if (upErr) { showDocHint(`Upload failed: ${upErr.message}`, true); docUpload.disabled = false; return; }

      const category = window.prompt('Category for this file? (e.g. Welcome Package, Contract, Care Guide)', 'Welcome Package') || 'Document';

      const { error: insErr } = await sb.from('documents').insert({
        client_id: shared ? null : selectedClientId,
        title: file.name,
        category,
        kind: 'file',
        file_path: path,
        file_name: file.name,
      });

      docUpload.disabled = false;
      if (insErr) { showDocHint(`Saved file, but record failed: ${insErr.message}`, true); return; }

      showDocHint('Uploaded ✓', true);
      loadDocuments(selectedClientId);
    });
  }

  // ---- Add a link ----
  if (docAddLink) {
    docAddLink.addEventListener('click', async () => {
      if (!selectedClientId) return;
      const title = window.prompt('Link title? (e.g. Pool Care Guide)');
      if (!title) return;
      const url = window.prompt('Paste the URL (https://…)');
      if (!url) return;
      const category = window.prompt('Category? (e.g. Guide, Education, FAQ)', 'Guide') || 'Link';

      const { error } = await sb.from('documents').insert({
        client_id: docShared.checked ? null : selectedClientId,
        title,
        category,
        kind: 'link',
        url,
      });
      if (error) { showDocHint(`Could not add link: ${error.message}`, true); return; }
      showDocHint('Link added ✓', true);
      loadDocuments(selectedClientId);
    });
  }

  async function deleteDoc(id, path) {
    if (!confirm('Remove this document?')) return;
    if (path) await sb.storage.from('documents').remove([path]); // delete the file too
    const { error } = await sb.from('documents').delete().eq('id', id);
    if (error) { showDocHint(`Could not remove: ${error.message}`, true); return; }
    loadDocuments(selectedClientId);
  }

  function showDocHint(msg, autoClear) {
    if (!docHint) return;
    docHint.textContent = msg;
    docHint.hidden = false;
    if (autoClear) setTimeout(() => { docHint.hidden = true; }, 4000);
  }

  function collectRepeater(type) {
    const rows = [...containerFor(type).querySelectorAll('.rep-row')];
    return rows.map(r => {
      if (type === 'timeline') {
        return {
          name:       r.querySelector('.rep-name').value.trim(),
          date_label: r.querySelector('.rep-date').value.trim(),
          status:     r.querySelector('.rep-status').value,
        };
      }
      if (type === 'note') {
        return {
          date: r.querySelector('.rep-date').value.trim(),
          text: r.querySelector('.rep-text').value.trim(),
        };
      }
      return {
        url:     r.querySelector('.rep-url').value.trim(),
        caption: r.querySelector('.rep-caption').value.trim(),
      };
    }).filter(o => {
      if (type === 'timeline') return o.name;   // drop blank phases
      if (type === 'note')     return o.text;   // drop blank notes
      return o.url;                             // drop photos with no URL
    });
  }

  // ============================================================
  // SAVE (insert if new, update if existing)
  // ============================================================
  editor.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedClientId) return;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    hideAlert();
    hideSuccess();

    const payload = {
      client_id:       selectedClientId,
      project_name:    f.name.value.trim(),
      status:          f.status.value,
      phase:           f.phase.value.trim(),
      est_completion:  f.completion.value.trim(),
      project_manager: f.pm.value.trim(),
      timeline:        collectRepeater('timeline'),
      notes:           collectRepeater('note'),
      photos:          collectRepeater('photo'),
      updated_at:      new Date().toISOString(),
    };

    try {
      if (currentProjectId) {
        const { error } = await sb.from('projects').update(payload).eq('id', currentProjectId);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from('projects').insert(payload).select('*').single();
        if (error) throw error;
        currentProjectId = data.id;
      }

      projectsByClient[selectedClientId] = { ...payload, id: currentProjectId };
      deleteBtn.hidden = false;
      renderClientList();
      flashSaved();

    } catch (err) {
      showAlert(err.message || 'Could not save changes.');
      saveBtn.textContent = 'Save changes';
    } finally {
      saveBtn.disabled = false;
    }
  });

  // ============================================================
  // DELETE PROJECT
  // ============================================================
  deleteBtn.addEventListener('click', async () => {
    if (!currentProjectId) return;
    if (!confirm('Delete this client’s project? This cannot be undone.')) return;

    const { error } = await sb.from('projects').delete().eq('id', currentProjectId);
    if (error) { showAlert(error.message); return; }

    delete projectsByClient[selectedClientId];
    selectClient(selectedClientId); // re-render form as blank/new
    flashSaved('Project deleted');
  });

  // ============================================================
  // HELPERS
  // ============================================================
  function displayName(c) {
    return [c?.first_name, c?.last_name].filter(Boolean).join(' ') || c?.email || 'Client';
  }

  function statusClass(status = '') {
    const s = status.toLowerCase();
    if (s.includes('complete')) return 'complete';
    if (s.includes('hold'))     return 'hold';
    if (s.includes('progress')) return 'progress';
    return 'pending';
  }

  let savedTimer = null;
  function flashSaved(msg = '✓ Changes saved — your client can see them now.') {
    // Prominent green banner
    editorSuccess.textContent = msg;
    editorSuccess.hidden = false;
    // Button turns green and says "Saved ✓"
    saveBtn.textContent = 'Saved ✓';
    saveBtn.classList.add('is-saved');

    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      editorSuccess.hidden = true;
      saveBtn.textContent = 'Save changes';
      saveBtn.classList.remove('is-saved');
    }, 3500);
  }

  function showAlert(msg)  { editorAlert.textContent = msg; editorAlert.hidden = false; }
  function hideAlert()     { editorAlert.hidden = true; }
  function hideSuccess()   { editorSuccess.hidden = true; }

  function todayLabel() {
    return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // For use inside HTML attribute values
  function attr(str) { return escapeHtml(str); }

});
