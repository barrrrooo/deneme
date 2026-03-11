/* ─── Router ─────────────────────────────────────────────────────────────────── */
const Router = {
  handlers: [],
  navigate(path) {
    history.pushState(null, '', path);
    this.dispatch(path);
  },
  on(pattern, handler) {
    this.handlers.push({ pattern, handler });
  },
  dispatch(path) {
    for (const { pattern, handler } of this.handlers) {
      const match = path.match(pattern);
      if (match) {
        handler(...match.slice(1));
        return;
      }
    }
  },
  init() {
    window.addEventListener('popstate', () => this.dispatch(location.pathname));
    this.dispatch(location.pathname);
  },
};

/* ─── API helper ─────────────────────────────────────────────────────────────── */
async function api(path, options = {}) {
  const res = await fetch('/api' + path, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/* ─── Toast ──────────────────────────────────────────────────────────────────── */
let toastTimer;
function showToast(msg, type = '') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'toast show ' + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast ' + type; }, 3000);
}

/* ─── Image Modal ────────────────────────────────────────────────────────────── */
function openModal(src) {
  let overlay = document.getElementById('img-modal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'img-modal';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = '<img>';
    overlay.addEventListener('click', () => overlay.classList.remove('open'));
    document.body.appendChild(overlay);
  }
  overlay.querySelector('img').src = src;
  overlay.classList.add('open');
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */
function timeAgo(ts) {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return diff + 's ago';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}

function formatDate(ts) {
  return new Date(ts * 1000).toLocaleString();
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatComment(text) {
  return escapeHtml(text)
    .split('\n')
    .map(line => {
      if (line.startsWith('&gt;&gt;')) {
        return `<span class="quotelink">${line}</span>`;
      }
      if (line.startsWith('&gt;')) {
        return `<span class="greentext">${line}</span>`;
      }
      return line;
    })
    .join('\n');
}

function renderImage(path, name) {
  if (!path) return '';
  return `
    <div class="post-image">
      <img src="${path}" alt="${escapeHtml(name || 'image')}"
           onclick="openModal('${path}')" title="Click to expand">
      <div class="image-info">${escapeHtml(name || '')}</div>
    </div>`;
}

function renderPostHeader(post, isOp = false) {
  const badges = [
    isOp && post.pinned ? '<span class="post-badge badge-pinned">Pinned</span>' : '',
    isOp && post.locked ? '<span class="post-badge badge-locked">Locked</span>' : '',
  ].join('');

  const subject = post.subject
    ? `<span class="post-subject">${escapeHtml(post.subject)}</span>` : '';

  return `
    <div class="post-header">
      ${subject}
      <span class="post-name">${escapeHtml(post.name || 'Anonymous')}</span>
      <span class="post-time" title="${formatDate(post.created_at)}">${timeAgo(post.created_at)}</span>
      <span class="post-number">${post.id}</span>
      ${badges}
    </div>`;
}

/* ─── Header ─────────────────────────────────────────────────────────────────── */
let cachedBoards = [];

async function renderHeader(activeSlug = '') {
  if (!cachedBoards.length) {
    try { cachedBoards = await api('/boards'); } catch {}
  }
  const links = cachedBoards.map(b =>
    `<a class="header-board-link" href="/board/${b.slug}" data-link>/${b.slug}/</a>`
  ).join('');

  return `
    <header class="site-header">
      <div class="header-inner">
        <div class="site-logo" data-link href="/">Chan<span>board</span></div>
        <nav class="header-boards">${links}</nav>
      </div>
    </header>`;
}

function renderFooter() {
  return `
    <footer class="site-footer">
      Chanboard &mdash; An anonymous imageboard &mdash;
      <a href="/" data-link>Return to Home</a>
    </footer>`;
}

/* ─── Board Index Page ───────────────────────────────────────────────────────── */
async function renderBoardIndex() {
  const app = document.getElementById('app');
  app.innerHTML = await renderHeader() + `<div class="page"><div class="loading">Loading boards</div></div>` + renderFooter();
  bindLinks();

  let boards;
  try {
    boards = await api('/boards');
    cachedBoards = boards;
  } catch (e) {
    app.querySelector('.page').innerHTML = `<div class="error-box">${e.message}</div>`;
    return;
  }

  const cards = boards.map(b => `
    <div class="board-card" onclick="Router.navigate('/board/${b.slug}')">
      <div class="board-card-header">
        <span class="board-slug">${escapeHtml(b.slug)}</span>
        <span class="board-name">${escapeHtml(b.name)}</span>
      </div>
      <div class="board-desc">${escapeHtml(b.description)}</div>
      <div class="board-stats">
        <span>&#128172; ${b.thread_count} threads</span>
        <span>&#128196; ${b.post_count} posts</span>
      </div>
    </div>
  `).join('');

  app.querySelector('.page').innerHTML = `
    <div class="board-index-title">
      <h1>Chanboard</h1>
      <p>An anonymous imageboard. Choose a board to start posting.</p>
    </div>
    <div class="boards-grid">${cards}</div>
  `;
  bindLinks();
}

/* ─── Board Page ─────────────────────────────────────────────────────────────── */
async function renderBoard(slug, page = 1) {
  const app = document.getElementById('app');
  app.innerHTML = await renderHeader(slug) + `<div class="page"><div class="loading">Loading /${slug}/</div></div>` + renderFooter();
  bindLinks();

  let data;
  try {
    data = await api(`/boards/${slug}/threads?page=${page}`);
  } catch (e) {
    app.querySelector('.page').innerHTML = `<div class="error-box">${e.message}</div>`;
    return;
  }

  const { board, threads, total, pages } = data;

  const threadCards = threads.length ? threads.map(t => renderThreadCard(t, slug)).join('') : `
    <div class="empty-state">
      <div class="empty-icon">&#128220;</div>
      <h3>No threads yet</h3>
      <p>Be the first to post something!</p>
    </div>`;

  const pagination = renderPagination(page, pages, p => Router.navigate(`/board/${slug}?page=${p}`));

  app.querySelector('.page').innerHTML = `
    <div class="board-header">
      <div>
        <div class="board-header-title">
          <span class="board-header-slug">${escapeHtml(board.slug)}</span>
          <span class="board-header-name">${escapeHtml(board.name)}</span>
        </div>
        <div class="board-header-desc">${escapeHtml(board.description)}</div>
      </div>
      <button class="btn btn-primary" id="toggle-new-thread">+ New Thread</button>
    </div>

    <div class="new-thread-form" id="new-thread-form">
      <h3>Start a New Thread on /${escapeHtml(board.slug)}/</h3>
      <div id="form-msg"></div>
      <form id="thread-form" enctype="multipart/form-data">
        <div class="form-row">
          <div class="form-group" style="flex:2">
            <label>Subject (optional)</label>
            <input type="text" name="subject" placeholder="Thread subject..." maxlength="100">
          </div>
          <div class="form-group">
            <label>Name</label>
            <input type="text" name="name" placeholder="Anonymous" maxlength="50">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group full">
            <label>Comment *</label>
            <textarea name="comment" placeholder="What's on your mind?" required maxlength="2000"></textarea>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Image (optional)</label>
            <input type="file" name="image" accept="image/*">
            <span class="file-hint">JPG, PNG, GIF, WEBP &mdash; Max 4MB</span>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Post Thread</button>
          <button type="button" class="btn btn-secondary" id="cancel-thread">Cancel</button>
        </div>
      </form>
    </div>

    <div id="threads-container">${threadCards}</div>
    ${pagination}
  `;

  // Toggle form
  document.getElementById('toggle-new-thread').addEventListener('click', () => {
    document.getElementById('new-thread-form').classList.toggle('open');
  });
  document.getElementById('cancel-thread').addEventListener('click', () => {
    document.getElementById('new-thread-form').classList.remove('open');
  });

  // Submit new thread
  document.getElementById('thread-form').addEventListener('submit', async e => {
    e.preventDefault();
    const msgEl = document.getElementById('form-msg');
    const form = e.target;
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Posting...';
    msgEl.innerHTML = '';
    try {
      const fd = new FormData(form);
      const result = await api(`/boards/${slug}/threads`, { method: 'POST', body: fd });
      showToast('Thread posted!', 'success');
      Router.navigate(`/thread/${result.id}`);
    } catch (err) {
      msgEl.innerHTML = `<div class="error-box">${err.message}</div>`;
      btn.disabled = false;
      btn.textContent = 'Post Thread';
    }
  });

  bindLinks();
}

function renderThreadCard(t, slug) {
  const repliesPreview = t.last_replies.map(r => `
    <div class="reply-post">
      ${renderPostHeader(r)}
      <div class="post-body">
        ${renderImage(r.image_path, r.image_name)}
        <div class="post-comment">${formatComment(r.comment)}</div>
      </div>
    </div>`).join('');

  const omitted = t.reply_count - t.last_replies.length;
  const omittedMsg = omitted > 0
    ? `<div class="reply-omitted">${omitted} post${omitted > 1 ? 's' : ''} omitted. <a href="/thread/${t.id}" data-link>View thread</a></div>`
    : '';

  return `
    <div class="thread-card" id="t${t.id}">
      <div class="thread-op">
        ${renderPostHeader(t, true)}
        <div class="post-body">
          ${renderImage(t.image_path, t.image_name)}
          <div class="post-comment">${formatComment(t.comment)}</div>
        </div>
      </div>
      ${omittedMsg}
      <div class="thread-replies">${repliesPreview}</div>
      <div class="thread-footer">
        <div class="thread-stats">
          <span>&#128172; ${t.reply_count} repl${t.reply_count === 1 ? 'y' : 'ies'}</span>
          <span>&#128336; ${timeAgo(t.last_reply_at)}</span>
        </div>
        <div class="thread-actions">
          <a class="btn btn-secondary btn-sm" href="/thread/${t.id}" data-link>View Thread</a>
        </div>
      </div>
    </div>`;
}

/* ─── Thread Page ────────────────────────────────────────────────────────────── */
async function renderThread(threadId) {
  const app = document.getElementById('app');
  app.innerHTML = await renderHeader() + `<div class="page"><div class="loading">Loading thread</div></div>` + renderFooter();
  bindLinks();

  let data;
  try {
    data = await api(`/threads/${threadId}`);
  } catch (e) {
    app.querySelector('.page').innerHTML = `<div class="error-box">${e.message}</div>`;
    return;
  }

  const { thread, posts } = data;

  const postHtml = posts.map(p => `
    <div class="reply-post-full" id="p${p.id}">
      ${renderPostHeader(p)}
      <div class="post-body">
        ${renderImage(p.image_path, p.image_name)}
        <div class="post-comment">${formatComment(p.comment)}</div>
      </div>
    </div>`).join('');

  const lockedNotice = thread.locked
    ? `<div class="error-box" style="margin-bottom:12px">&#128274; This thread is locked. No new replies.</div>` : '';

  app.querySelector('.page').innerHTML = `
    <div class="thread-page-header">
      <div class="breadcrumb">
        <a href="/" data-link>Home</a>
        <span>/</span>
        <a href="/board/${thread.board_slug}" data-link>/${thread.board_slug}/ - ${escapeHtml(thread.board_name)}</a>
        <span>/</span>
        Thread #${thread.id}
      </div>
      ${!thread.locked ? `<button class="btn btn-primary btn-sm" id="toggle-reply">+ Reply</button>` : '<span class="post-badge badge-locked">Locked</span>'}
    </div>

    ${!thread.locked ? `
    <div class="reply-form-container" id="reply-form">
      <h3 style="color:var(--blue-dark);font-size:1rem;margin-bottom:12px;border-bottom:1px solid var(--blue-light);padding-bottom:8px">
        Post a Reply
      </h3>
      <div id="reply-msg"></div>
      <form id="post-form" enctype="multipart/form-data">
        <div class="form-row">
          <div class="form-group">
            <label>Name</label>
            <input type="text" name="name" placeholder="Anonymous" maxlength="50">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group full">
            <label>Comment *</label>
            <textarea name="comment" placeholder="Write a reply..." required maxlength="2000"></textarea>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Image (optional)</label>
            <input type="file" name="image" accept="image/*">
            <span class="file-hint">JPG, PNG, GIF, WEBP &mdash; Max 4MB</span>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Post Reply</button>
          <button type="button" class="btn btn-secondary" id="cancel-reply">Cancel</button>
        </div>
      </form>
    </div>` : ''}

    ${lockedNotice}

    <div class="thread-posts">
      <div class="op-post">
        ${renderPostHeader(thread, true)}
        <div class="post-body">
          ${renderImage(thread.image_path, thread.image_name)}
          <div class="post-comment">${formatComment(thread.comment)}</div>
        </div>
      </div>
      ${postHtml}
    </div>

    ${!thread.locked ? `
    <div style="text-align:center;padding:16px 0">
      <button class="btn btn-primary" id="bottom-reply">+ Reply to Thread</button>
    </div>` : ''}
  `;

  if (!thread.locked) {
    const toggleReply = () => {
      const form = document.getElementById('reply-form');
      form.classList.toggle('open');
      if (form.classList.contains('open')) form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    document.getElementById('toggle-reply').addEventListener('click', toggleReply);
    document.getElementById('bottom-reply').addEventListener('click', toggleReply);
    document.getElementById('cancel-reply').addEventListener('click', () => {
      document.getElementById('reply-form').classList.remove('open');
    });

    document.getElementById('post-form').addEventListener('submit', async e => {
      e.preventDefault();
      const msgEl = document.getElementById('reply-msg');
      const form = e.target;
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Posting...';
      msgEl.innerHTML = '';
      try {
        const fd = new FormData(form);
        await api(`/threads/${threadId}/posts`, { method: 'POST', body: fd });
        showToast('Reply posted!', 'success');
        form.reset();
        document.getElementById('reply-form').classList.remove('open');
        await renderThread(threadId);
      } catch (err) {
        msgEl.innerHTML = `<div class="error-box">${err.message}</div>`;
        btn.disabled = false;
        btn.textContent = 'Post Reply';
      }
    });
  }

  bindLinks();
}

/* ─── Pagination ─────────────────────────────────────────────────────────────── */
function renderPagination(current, total, onClick) {
  if (total <= 1) return '';
  const pages = [];
  for (let i = 1; i <= total; i++) {
    pages.push(`<button class="page-btn ${i === current ? 'active' : ''}" onclick="(${onClick.toString()})(${i})">${i}</button>`);
  }
  return `
    <div class="pagination">
      <button class="page-btn" ${current <= 1 ? 'disabled' : ''} onclick="(${onClick.toString()})(${current - 1})">&#8592; Prev</button>
      ${pages.join('')}
      <button class="page-btn" ${current >= total ? 'disabled' : ''} onclick="(${onClick.toString()})(${current + 1})">Next &#8594;</button>
    </div>`;
}

/* ─── Link Interception ──────────────────────────────────────────────────────── */
function bindLinks() {
  document.querySelectorAll('[data-link], [href][data-link]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      const href = el.getAttribute('href') || el.getAttribute('data-href');
      if (href) Router.navigate(href);
    });
  });

  // Logo click
  const logo = document.querySelector('.site-logo');
  if (logo) logo.addEventListener('click', () => Router.navigate('/'));
}

/* ─── Routes ─────────────────────────────────────────────────────────────────── */
Router.on(/^\/$/, () => renderBoardIndex());
Router.on(/^\/board\/([^/?]+)/, (slug) => {
  const page = parseInt(new URLSearchParams(location.search).get('page')) || 1;
  renderBoard(slug, page);
});
Router.on(/^\/thread\/(\d+)/, (id) => renderThread(id));

Router.init();
