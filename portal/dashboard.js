document.addEventListener('DOMContentLoaded', async () => {

  // ============================================================
  // AUTH GUARD — no session means you can't see this page
  // ============================================================
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    window.location.href = 'login.html';
    return;
  }
  const authUser = session.user;

  // Build a friendly display name from signup metadata, falling back to email
  const meta = authUser.user_metadata || {};
  const fullName = [meta.first_name, meta.last_name].filter(Boolean).join(' ');
  const user = {
    id:    authUser.id,
    email: authUser.email,
    name:  fullName || authUser.email,
  };

  // ============================================================
  // ELEMENT REFS
  // ============================================================
  const navUserName   = document.getElementById('js-user-name');
  const userAvatar    = document.getElementById('js-user-avatar');
  const logoutBtn     = document.getElementById('js-logout-btn');
  const projectName   = document.getElementById('js-project-name');
  const statusBadge   = document.getElementById('js-status-badge');
  const statusLabel   = document.getElementById('js-status-label');
  const phaseEl       = document.getElementById('js-phase');
  const completionEl  = document.getElementById('js-completion');
  const lastUpdatedEl = document.getElementById('js-last-updated');
  const pmNameEl      = document.getElementById('js-pm-name');
  const timelineEl    = document.getElementById('js-timeline');
  const timelineCount = document.getElementById('js-timeline-count');
  const notesListEl   = document.getElementById('js-notes-list');
  const photoGridEl   = document.getElementById('js-photo-grid');
  const photoCount    = document.getElementById('js-photo-count');
  const photoEmpty    = document.getElementById('js-photo-empty');

  // ============================================================
  // POPULATE NAV USER
  // ============================================================
  if (navUserName) navUserName.textContent = user.name || user.email;
  if (userAvatar)  userAvatar.textContent  = (user.name || user.email).charAt(0).toUpperCase();

  // ============================================================
  // LOGOUT
  // ============================================================
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await sb.auth.signOut();
      window.location.href = 'login.html';
    });
  }

  // ============================================================
  // PHOTO LIGHTBOX — click a photo to view large + download
  // ============================================================
  const lightbox         = document.getElementById('js-lightbox');
  const lightboxImg      = document.getElementById('js-lightbox-img');
  const lightboxCaption  = document.getElementById('js-lightbox-caption');
  const lightboxClose    = document.getElementById('js-lightbox-close');
  const lightboxDownload = document.getElementById('js-lightbox-download');
  let currentPhotoUrl  = '';
  let currentPhotoName = 'project-photo';

  if (photoGridEl && lightbox) {
    // One delegated listener handles every photo (now and after re-render)
    photoGridEl.addEventListener('click', (e) => {
      const item = e.target.closest('.photo-item');
      if (item) openLightbox(item.dataset.url, item.dataset.caption);
    });

    lightboxClose.addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !lightbox.hidden) closeLightbox(); });
    lightboxDownload.addEventListener('click', downloadCurrentPhoto);
  }

  function openLightbox(url, caption) {
    currentPhotoUrl  = url || '';
    currentPhotoName = (caption || 'project-photo').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'project-photo';
    lightboxImg.src = currentPhotoUrl;
    lightboxImg.alt = caption || '';
    lightboxCaption.textContent = caption || '';
    lightboxCaption.hidden = !caption;
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden'; // stop background scroll
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lightboxImg.src = '';
    document.body.style.overflow = '';
  }

  async function downloadCurrentPhoto() {
    if (!currentPhotoUrl) return;
    const label = lightboxDownload.textContent;
    lightboxDownload.textContent = 'Saving…';
    try {
      // Fetch the image as data so the browser saves it instead of navigating to it
      const res  = await fetch(currentPhotoUrl);
      const blob = await res.blob();
      const ext  = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${currentPhotoName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      // Fallback if the download is blocked — open it so they can save manually
      window.open(currentPhotoUrl, '_blank', 'noopener');
    } finally {
      lightboxDownload.textContent = label;
    }
  }

  // ============================================================
  // LOAD PROJECT DATA + DOCUMENTS
  // ============================================================
  loadProjectData();
  loadClientDocuments();

  // ============================================================
  // DOCUMENTS & RESOURCES — this client's files/links + shared ones
  // ============================================================
  async function loadClientDocuments() {
    const grid  = document.getElementById('js-docs-grid');
    const count = document.getElementById('js-docs-count');
    const empty = document.getElementById('js-docs-empty');
    if (!grid) return;

    const { data, error } = await sb
      .from('documents')
      .select('*')
      .or(`client_id.eq.${user.id},client_id.is.null`)
      .order('created_at', { ascending: true });

    if (error) {
      grid.innerHTML = `<p class="docs-empty">Couldn’t load documents right now.</p>`;
      return;
    }

    const docs = data || [];
    if (count) count.textContent = String(docs.length);

    if (!docs.length) {
      grid.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;

    grid.innerHTML = docs.map(d => {
      const icon = d.kind === 'link' ? '🔗' : '📄';
      return `
        <button type="button" class="doc-card" data-id="${d.id}" data-kind="${escapeHtml(d.kind)}">
          <span class="doc-card__icon" aria-hidden="true">${icon}</span>
          <span class="doc-card__text">
            <span class="doc-card__title">${escapeHtml(d.title)}</span>
            <span class="doc-card__cat">${escapeHtml(d.category || '')}</span>
          </span>
          <span class="doc-card__action">${d.kind === 'link' ? 'Open ↗' : 'View / Save'}</span>
        </button>`;
    }).join('');

    grid.querySelectorAll('.doc-card').forEach(btn => {
      const doc = docs.find(d => d.id === btn.dataset.id);
      btn.addEventListener('click', () => openDocument(doc));
    });
  }

  async function openDocument(doc) {
    if (!doc) return;
    if (doc.kind === 'link') {
      window.open(doc.url, '_blank', 'noopener');
      return;
    }
    // Private file → generate a short-lived signed URL, then open it
    const { data, error } = await sb.storage
      .from('documents')
      .createSignedUrl(doc.file_path, 60);
    if (error || !data?.signedUrl) {
      alert('Sorry — this file could not be opened right now.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  async function loadProjectData() {
    try {

      // Row Level Security guarantees this only ever returns THIS user's project
      const { data: project, error } = await sb
        .from('projects')
        .select('*')
        .eq('client_id', user.id)
        .maybeSingle();

      if (error) throw error;

      if (!project) {
        // Logged in, but no project row assigned to this account yet
        if (projectName) projectName.textContent = 'No project assigned yet';
        if (statusLabel) statusLabel.textContent = 'Pending';
        return;
      }

      renderProject(project);

    } catch (err) {
      console.error('Error loading project data:', err);
      if (projectName) projectName.textContent = 'Could not load your project';
    }
  }

  // ============================================================
  // RENDER PROJECT
  // ============================================================
  function renderProject(project) {
    // Header
    if (projectName)   projectName.textContent = project.project_name;
    if (phaseEl)       phaseEl.textContent      = project.phase;
    if (completionEl)  completionEl.textContent  = project.est_completion;
    if (lastUpdatedEl) lastUpdatedEl.textContent = formatDate(project.updated_at);
    if (pmNameEl)      pmNameEl.textContent      = project.project_manager;

    // Status badge
    renderStatus(project.status);

    // Timeline
    renderTimeline(project.timeline);

    // Notes
    renderNotes(project.notes);

    // Photos
    renderPhotos(project.photos);
  }

  // ---- Status Badge ----
  function renderStatus(status) {
    if (!statusLabel || !statusBadge) return;

    const dot = statusBadge.querySelector('.status-dot');
    statusLabel.textContent = status;

    if (dot) {
      dot.className = 'status-dot';
      if (status.toLowerCase().includes('complete')) {
        dot.classList.add('status-dot--complete');
      } else if (status.toLowerCase().includes('pending') || status.toLowerCase().includes('not started')) {
        dot.classList.add('status-dot--pending');
      }
      // default = pulsing amber (in progress)
    }
  }

  // ---- Timeline ----
  function renderTimeline(phases) {
    if (!timelineEl || !phases?.length) return;

    if (timelineCount) timelineCount.textContent = `${phases.length} phases`;

    timelineEl.innerHTML = phases.map((phase, i) => {
      const isComplete = phase.status === 'complete';
      const isActive   = phase.status === 'active';
      const dotClass   = isComplete ? 'timeline-item__dot--complete'
                       : isActive   ? 'timeline-item__dot--active'
                       : '';
      const nameClass  = (!isComplete && !isActive) ? 'timeline-item__name--muted' : '';

      return `
        <div class="timeline-item">
          <div class="timeline-item__dot ${dotClass}" aria-hidden="true"></div>
          ${i < phases.length - 1 ? '<div class="timeline-item__line"></div>' : ''}
          <div class="timeline-item__body">
            <p class="timeline-item__name ${nameClass}">${escapeHtml(phase.name)}</p>
            <p class="timeline-item__date">${escapeHtml(phase.date_label)}</p>
          </div>
        </div>
      `;
    }).join('');
  }

  // ---- Notes ----
  function renderNotes(notes) {
    if (!notesListEl || !notes?.length) return;

    notesListEl.innerHTML = notes.map(note => `
      <article class="note-item">
        <p class="note-item__date">${escapeHtml(note.date)}</p>
        <p class="note-item__text">${escapeHtml(note.text)}</p>
      </article>
    `).join('');
  }

  // ---- Photos ----
  function renderPhotos(photos) {
    if (!photoGridEl) return;

    if (!photos?.length) {
      photoGridEl.innerHTML = '';
      if (photoEmpty) photoEmpty.hidden = false;
      return;
    }

    if (photoEmpty) photoEmpty.hidden = true;
    if (photoCount) photoCount.textContent = `${photos.length} photo${photos.length !== 1 ? 's' : ''}`;

    // Each photo is a button so it's keyboard-accessible and clearly clickable
    photoGridEl.innerHTML = photos.map(photo => `
      <button type="button" class="photo-item"
              data-url="${escapeHtml(photo.url)}"
              data-caption="${escapeHtml(photo.caption)}">
        <img
          src="${escapeHtml(photo.url)}"
          alt="${escapeHtml(photo.caption)}"
          loading="lazy"
          decoding="async"
        />
        ${photo.caption ? `<span class="photo-item__label">${escapeHtml(photo.caption)}</span>` : ''}
      </button>
    `).join('');
  }

  // ============================================================
  // STUB DATA (remove when Supabase is connected)
  // ============================================================
  function getStubProject() {
    return {
      project_name:    'Hillcrest Backyard Pool — Anderson Residence',
      status:          'In Progress',
      phase:           'Excavation & Gunite',
      est_completion:  'August 14, 2026',
      updated_at:      new Date().toISOString(),
      project_manager: 'Miguelle F.',
      timeline: [
        { name: 'Contract Signed',      date_label: 'May 2, 2026',    status: 'complete' },
        { name: 'Permits Approved',     date_label: 'May 12, 2026',   status: 'complete' },
        { name: 'Excavation & Gunite',  date_label: 'May 20 – Jun 6', status: 'active'   },
        { name: 'Plumbing & Electric',  date_label: 'Jun 9 – Jun 27', status: 'pending'  },
        { name: 'Tile & Coping',        date_label: 'Jun 30 – Jul 14',status: 'pending'  },
        { name: 'Plaster & Fill',       date_label: 'Jul 15 – Jul 22',status: 'pending'  },
        { name: 'Final Walkthrough',    date_label: 'Aug 14, 2026',   status: 'pending'  },
      ],
      notes: [
        {
          date: 'May 23, 2026',
          text: 'Excavation is complete. Gunite crew is scheduled for May 27th. We are running on schedule — no delays to report.',
        },
        {
          date: 'May 15, 2026',
          text: 'Permits came back approved. Excavation begins Monday the 20th. Equipment will be on site Friday afternoon.',
        },
        {
          date: 'May 2, 2026',
          text: 'Contract signed and deposit received. Welcome to the project, Anderson family! We\'ll keep this dashboard updated every step of the way.',
        },
      ],
      photos: [
        {
          url:     'https://images.unsplash.com/photo-1575429198097-0414ec08e8cd?w=800&q=80',
          caption: 'Excavation Day 1',
        },
        {
          url:     'https://images.unsplash.com/photo-1519315901367-f34ff9154487?w=800&q=80',
          caption: 'Site prep complete',
        },
        {
          url:     'https://images.unsplash.com/photo-1582560475093-ba66accbc095?w=800&q=80',
          caption: 'Equipment on site',
        },
      ],
    };
  }

  // ============================================================
  // HELPERS
  // ============================================================
  function formatDate(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleDateString('en-US', {
      month: 'short',
      day:   'numeric',
      year:  'numeric',
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g,  '&amp;')
      .replace(/</g,  '&lt;')
      .replace(/>/g,  '&gt;')
      .replace(/"/g,  '&quot;')
      .replace(/'/g,  '&#39;');
  }

  function simulateDelay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

});
