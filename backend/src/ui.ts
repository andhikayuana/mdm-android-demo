const styles = `
  :root { color-scheme: dark; --bg:#0f1115; --panel:#171a21; --line:#2a2f3a; --text:#e7e9ee; --muted:#8b93a1; --accent:#4f8cff; --ok:#2fbf71; --bad:#e5534b; }
  * { box-sizing: border-box; }
  body { margin:0; font:14px/1.5 ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); }
  button, input, select, textarea { font:inherit; color:inherit; background:#10131a; border:1px solid var(--line); border-radius:6px; padding:7px 10px; }
  button { cursor:pointer; background:var(--panel); }
  button.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
  button.danger { border-color:#6b2b28; color:#ffb3ae; }
  main { max-width:1120px; margin:0 auto; padding:24px; }
  header.top { display:flex; align-items:center; gap:12px; padding:14px 24px; border-bottom:1px solid var(--line); background:var(--panel); }
  header.top h1 { font-size:16px; margin:0; flex:1; }
  .tag { padding:2px 8px; border-radius:999px; border:1px solid var(--line); font-size:12px; color:var(--muted); }
  .tag.ok { color:var(--ok); border-color:#1e5c3a; }
  .tag.bad { color:var(--bad); border-color:#6b2b28; }
  nav.tabs { display:flex; gap:6px; margin-bottom:18px; flex-wrap:wrap; }
  nav.tabs button.active { background:var(--accent); border-color:var(--accent); }
  section.panel { display:none; }
  section.panel.active { display:block; }
  table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:8px; overflow:hidden; }
  th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); vertical-align:top; font-size:13px; }
  th { color:var(--muted); font-weight:600; background:#12151c; }
  tr:last-child td { border-bottom:none; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:14px; margin-bottom:12px; }
  .card h3 { margin:0 0 4px; font-size:14px; }
  .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
  textarea { width:100%; min-height:110px; font-family:ui-monospace,monospace; font-size:12px; }
  .muted { color:var(--muted); font-size:12px; }
  .login { max-width:360px; margin:12vh auto; background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:24px; }
  .login h1 { margin-top:0; font-size:18px; }
  .login label { display:block; margin:12px 0 4px; color:var(--muted); font-size:12px; }
  .login input { width:100%; }
  #toast { position:fixed; right:16px; bottom:16px; padding:10px 14px; border-radius:8px; background:#1d2431; border:1px solid var(--line); opacity:0; transition:opacity .2s; }
  #toast.show { opacity:1; }
  pre { white-space:pre-wrap; word-break:break-all; background:#10131a; padding:10px; border-radius:6px; border:1px solid var(--line); }
  .qr { background:#fff; padding:10px; border-radius:8px; width:220px; height:220px; margin:8px 0; }
  .qr svg { width:100%; height:100%; }
  details summary { cursor:pointer; color:var(--muted); }
`

export function loginPage(): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MDM PoC Admin</title><style>${styles}</style></head>
<body>
<div class="login">
  <h1>MDM PoC Admin</h1>
  <p class="muted">Demo accounts: admin@demo.local / admin123, operator@demo.local / operator123, auditor@demo.local / auditor123</p>
  <label>Email</label><input id="email" type="email" autocomplete="username">
  <label>Password</label><input id="password" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')login()">
  <div style="margin-top:16px"><button class="primary" style="width:100%" onclick="login()">Sign in</button></div>
  <p id="error" class="muted" style="color:var(--bad);min-height:18px;margin-bottom:0"></p>
</div>
<script>
async function login() {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: document.getElementById('email').value, password: document.getElementById('password').value })
  });
  if (!res.ok) { document.getElementById('error').textContent = 'Invalid credentials'; return; }
  const data = await res.json();
  localStorage.setItem('mdm_admin_token', data.token);
  localStorage.setItem('mdm_admin_user', JSON.stringify(data.user));
  location.href = '/ui';
}
if (localStorage.getItem('mdm_admin_token')) location.href = '/ui';
</script>
</body></html>`
}

export function dashboardPage(): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MDM PoC Admin</title><style>${styles}</style></head>
<body>
<header class="top">
  <h1>MDM PoC Admin</h1>
  <span id="whoami" class="muted"></span>
  <span id="role" class="tag"></span>
  <button onclick="logout()">Log out</button>
</header>
<main>
  <nav class="tabs">
    <button data-tab="groups" class="active" onclick="showTab('groups')">Groups &amp; Policies</button>
    <button data-tab="devices" onclick="showTab('devices')">Devices</button>
    <button data-tab="enroll" onclick="showTab('enroll')">Enrollment Tokens</button>
    <button data-tab="audit" onclick="showTab('audit')">Audit Logs</button>
    <button data-tab="users" id="users-tab-btn" onclick="showTab('users')" style="display:none">Users</button>
  </nav>

  <section id="tab-groups" class="panel active">
    <div class="card">
      <h3>New group</h3>
      <div class="row">
        <input id="new-name" placeholder="Group name">
        <input id="new-desc" placeholder="Description" style="flex:1">
        <button class="primary" onclick="createGroup()">Create</button>
      </div>
    </div>
    <div id="groups"></div>
  </section>

  <section id="tab-devices" class="panel">
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <span class="muted">Commands are delivered over the WebSocket; WorkManager is the offline fallback.</span>
      <button onclick="loadDevices()">Refresh</button>
    </div>
    <div id="devices"></div>
    <div id="device-detail" style="margin-top:12px"></div>
  </section>

  <section id="tab-enroll" class="panel">
    <div class="card">
      <h3>Generate enrollment token</h3>
      <div class="row" id="token-create-row">
        <select id="token-group"></select>
        <button class="primary" onclick="createToken()">Generate</button>
      </div>
      <p class="muted" id="token-create-hint">One-time token, valid 24h by default. Give the token and server URL to the device.</p>
      <div id="token-result"></div>
    </div>
    <div class="row" style="justify-content:space-between;margin:12px 0 10px">
      <span class="muted">Tokens are shown once at creation. Revoke unused tokens to invalidate them.</span>
      <button onclick="loadTokens()">Refresh</button>
    </div>
    <div id="tokens"></div>
  </section>

  <section id="tab-audit" class="panel">
    <div class="card">
      <div class="row">
        <input id="audit-action" placeholder="action (e.g. POLICY_UPDATED)">
        <select id="audit-actor">
          <option value="">any actor</option>
          <option value="ADMIN">ADMIN</option>
          <option value="DEVICE">DEVICE</option>
        </select>
        <input id="audit-target" placeholder="target id">
        <select id="audit-limit" onchange="loadAudit(true)">
          <option value="25">25 / page</option>
          <option value="50" selected>50 / page</option>
          <option value="100">100 / page</option>
        </select>
        <button onclick="loadAudit(true)">Filter</button>
      </div>
    </div>
    <div id="audit"></div>
  </section>

  <section id="tab-users" class="panel">
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <span class="muted">Role changes are audited. Only SUPER_ADMIN can access this tab.</span>
      <button onclick="loadUsers()">Refresh</button>
    </div>
    <div id="users"></div>
  </section>
</main>
<div id="toast"></div>
<script>
const store = {
  token: localStorage.getItem('mdm_admin_token'),
  user: JSON.parse(localStorage.getItem('mdm_admin_user') || 'null')
};
if (!store.token) location.href = '/';
const canWrite = store.user && (store.user.role === 'SUPER_ADMIN' || store.user.role === 'OPERATOR');
document.getElementById('whoami').textContent = store.user ? store.user.email : '';
document.getElementById('role').textContent = store.user ? store.user.role : '';
if (store.user && store.user.role === 'SUPER_ADMIN') document.getElementById('users-tab-btn').style.display = '';
if (!canWrite) {
  document.getElementById('token-create-row').style.display = 'none';
  document.getElementById('token-create-hint').style.display = 'none';
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(function () { el.classList.remove('show'); }, 2200);
}
async function api(path, options) {
  const opts = options || {};
  const headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
  headers.authorization = 'Bearer ' + store.token;
  const res = await fetch(path, Object.assign({}, opts, { headers: headers }));
  if (res.status === 401) { localStorage.removeItem('mdm_admin_token'); location.href = '/'; return null; }
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok) { toast(data.error || ('HTTP ' + res.status)); return null; }
  return data;
}
function logout() { localStorage.removeItem('mdm_admin_token'); localStorage.removeItem('mdm_admin_user'); location.href = '/'; }
function showTab(name) {
  document.querySelectorAll('nav.tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
  document.querySelectorAll('section.panel').forEach(function (s) { s.classList.toggle('active', s.id === 'tab-' + name); });
  if (name === 'groups') loadGroups();
  if (name === 'devices') loadDevices();
  if (name === 'enroll') loadTokens();
  if (name === 'audit') loadAudit(true);
  if (name === 'users') loadUsers();
}

async function loadGroups() {
  const data = await api('/api/groups');
  if (!data) return;
  const host = document.getElementById('groups');
  host.innerHTML = data.groups.map(function (group) {
    return '<div class="card">'
      + '<div class="row" style="justify-content:space-between"><h3>' + esc(group.name) + ' <span class="tag">v' + group.policy_version + '</span></h3>'
      + '<span class="muted">' + esc(group.description) + '</span></div>'
      + '<textarea data-policy="' + esc(group.id) + '">' + esc(JSON.stringify(group.policy, null, 2)) + '</textarea>'
      + '<div class="row" style="margin-top:8px">' + (canWrite ? '<button class="primary" data-save="' + esc(group.id) + '">Save policy</button>' : '<span class="muted">Read-only role</span>') + '</div>'
      + '</div>';
  }).join('') || '<p class="muted">No groups.</p>';
  document.querySelectorAll('button[data-save]').forEach(function (btn) {
    btn.onclick = function () { savePolicy(btn.dataset.save); };
  });
  const select = document.getElementById('token-group');
  select.innerHTML = data.groups.map(function (group) { return '<option value="' + esc(group.id) + '">' + esc(group.name) + '</option>'; }).join('');
}
async function savePolicy(groupId) {
  const textarea = document.querySelector('textarea[data-policy="' + groupId + '"]');
  let policy;
  try { policy = JSON.parse(textarea.value); } catch (e) { toast('Policy is not valid JSON'); return; }
  const data = await api('/api/groups/' + groupId + '/policy', { method: 'PUT', body: JSON.stringify({ policy: policy }) });
  if (data) { toast('Policy updated to v' + data.group.policy_version); loadGroups(); }
}
async function createGroup() {
  const name = document.getElementById('new-name').value.trim();
  const description = document.getElementById('new-desc').value.trim();
  if (!name) { toast('Group name required'); return; }
  const data = await api('/api/groups', { method: 'POST', body: JSON.stringify({ name: name, description: description }) });
  if (data) { document.getElementById('new-name').value = ''; document.getElementById('new-desc').value = ''; toast('Group created'); loadGroups(); }
}

async function loadDevices() {
  const data = await api('/api/devices');
  if (!data) return;
  const host = document.getElementById('devices');
  if (!data.devices.length) { host.innerHTML = '<p class="muted">No devices enrolled yet.</p>'; return; }
  host.innerHTML = '<table><thead><tr><th>Model</th><th>UID</th><th>Group</th><th>OS</th><th>Patch</th><th>Policy</th><th>Compliance</th><th>Last seen</th><th>Actions</th></tr></thead><tbody>'
    + data.devices.map(function (d) {
      const policyTag = '<span class="tag ' + (d.policy_status === 'APPLIED' ? 'ok' : '') + '">' + esc(d.policy_status) + ' v' + d.applied_policy_version + '</span>';
      const complianceTag = '<span class="tag ' + (d.compliance_status === 'COMPLIANT' ? 'ok' : 'bad') + '">' + esc(d.compliance_status) + '</span>';
      const actions = '<button data-details="' + esc(d.id) + '">Details</button> '
        + (canWrite
          ? '<button data-command="SYNC_POLICY" data-device="' + esc(d.id) + '">Sync</button> '
            + '<button data-command="LOCK_NOW" data-device="' + esc(d.id) + '">Lock</button> '
            + '<button class="danger" data-command="REBOOT" data-device="' + esc(d.id) + '">Reboot</button>'
          : '<span class="muted">read-only</span>');
      return '<tr><td>' + esc(d.manufacturer) + ' ' + esc(d.model) + '</td><td class="muted">' + esc(d.device_uid) + '</td><td>' + esc(d.group_name) + '</td><td>' + esc(d.os_version) + ' (' + d.sdk_int + ')</td><td>' + esc(d.security_patch) + '</td><td>' + policyTag + '</td><td>' + complianceTag + '</td><td class="muted">' + esc(d.last_seen_at || 'never') + '</td><td>' + actions + '</td></tr>';
    }).join('') + '</tbody></table>';
  document.querySelectorAll('button[data-command]').forEach(function (btn) {
    btn.onclick = function () { queueCommand(btn.dataset.device, btn.dataset.command); };
  });
  document.querySelectorAll('button[data-details]').forEach(function (btn) {
    btn.onclick = function () { showDevice(btn.dataset.details); };
  });
}
function clearDeviceDetail() { document.getElementById('device-detail').innerHTML = ''; }
async function showDevice(deviceId) {
  const data = await api('/api/devices/' + deviceId);
  if (!data) return;
  const d = data.device;
  const commands = data.commands.map(function (cmd) {
    return '<tr><td>' + esc(cmd.type) + '</td><td><span class="tag">' + esc(cmd.status) + '</span></td><td class="muted">' + esc(cmd.result_message || '') + '</td><td class="muted">' + esc(cmd.created_at) + '</td><td class="muted">' + esc(cmd.acked_at || '-') + '</td></tr>';
  }).join('') || '<tr><td colspan="5" class="muted">No commands</td></tr>';
  const policy = data.group ? JSON.stringify(data.group.policy, null, 2) : '(group missing)';
  document.getElementById('device-detail').innerHTML = '<div class="card">'
    + '<div class="row" style="justify-content:space-between"><h3>' + esc(d.manufacturer) + ' ' + esc(d.model) + '</h3>'
    + '<span><button id="detail-refresh">Refresh</button> <button onclick="clearDeviceDetail()">Close</button></span></div>'
    + '<p class="muted">UID ' + esc(d.device_uid) + ' · OS ' + esc(d.os_version) + ' (SDK ' + d.sdk_int + ') · patch ' + esc(d.security_patch) + ' · last seen ' + esc(d.last_seen_at || 'never') + '</p>'
    + '<h3>Group policy' + (data.group ? ' (v' + data.group.policy_version + ')' : '') + '</h3>'
    + '<pre>' + esc(policy) + '</pre>'
    + '<h3>Recent commands</h3>'
    + '<table><thead><tr><th>Type</th><th>Status</th><th>Result</th><th>Queued</th><th>Acked</th></tr></thead><tbody>' + commands + '</tbody></table>'
    + '</div>';
  document.getElementById('detail-refresh').onclick = function () { showDevice(d.id); };
}
async function queueCommand(deviceId, type) {
  if (type === 'REBOOT' && !confirm('Queue remote reboot for this device?')) return;
  const data = await api('/api/devices/' + deviceId + '/commands', { method: 'POST', body: JSON.stringify({ type: type }) });
  if (data) toast(type + ' sent');
}

async function createToken() {
  const groupId = document.getElementById('token-group').value;
  if (!groupId) { toast('Create a group first'); return; }
  const data = await api('/api/enrollment-tokens', { method: 'POST', body: JSON.stringify({ group_id: groupId }) });
  if (!data) return;
  document.getElementById('token-result').innerHTML = '<div class="qr">' + data.qr_svg + '</div>'
    + '<p><strong>Token:</strong> <code>' + esc(data.token) + '</code> <button data-copy="' + esc(data.token) + '">Copy</button></p>'
    + '<p><strong>Expires:</strong> ' + esc(data.expires_at) + '</p>'
    + '<pre>' + esc(JSON.stringify(data.qr_payload, null, 2)) + '</pre>';
  document.querySelectorAll('button[data-copy]').forEach(function (btn) {
    btn.onclick = function () { copyText(btn.dataset.copy); };
  });
  loadTokens();
}
function copyText(text) {
  navigator.clipboard.writeText(text).then(function () { toast('Copied'); }, function () { toast('Copy failed'); });
}
async function loadTokens() {
  const data = await api('/api/enrollment-tokens');
  if (!data) return;
  const host = document.getElementById('tokens');
  if (!data.tokens.length) { host.innerHTML = '<p class="muted">No enrollment tokens yet.</p>'; return; }
  host.innerHTML = '<table><thead><tr><th>Group</th><th>Status</th><th>Expires</th><th>Used</th><th>Created by</th><th>Actions</th></tr></thead><tbody>'
    + data.tokens.map(function (token) {
      const tagClass = token.status === 'ACTIVE' ? 'ok' : (token.status === 'EXPIRED' ? 'bad' : '');
      const revoke = canWrite && token.status === 'ACTIVE'
        ? '<button class="danger" data-revoke="' + esc(token.id) + '">Revoke</button>'
        : '<span class="muted">-</span>';
      return '<tr><td>' + esc(token.group_name) + '</td><td><span class="tag ' + tagClass + '">' + esc(token.status) + '</span></td><td class="muted">' + esc(token.expires_at) + '</td><td class="muted">' + esc(token.used_at || '-') + '</td><td class="muted">' + esc(token.created_by_email || token.created_by) + '</td><td>' + revoke + '</td></tr>';
    }).join('') + '</tbody></table>';
  document.querySelectorAll('button[data-revoke]').forEach(function (btn) {
    btn.onclick = function () { revokeToken(btn.dataset.revoke); };
  });
}
async function revokeToken(id) {
  if (!confirm('Revoke this enrollment token? Devices that have not enrolled yet will no longer be able to use it.')) return;
  const data = await api('/api/enrollment-tokens/' + encodeURIComponent(id), { method: 'DELETE' });
  if (data) { toast('Token revoked'); loadTokens(); }
}

async function loadUsers() {
  const data = await api('/api/users');
  if (!data) return;
  const roles = ['SUPER_ADMIN', 'OPERATOR', 'AUDITOR'];
  document.getElementById('users').innerHTML = '<table><thead><tr><th>Email</th><th>Role</th><th>Created</th></tr></thead><tbody>'
    + data.users.map(function (user) {
      const options = roles.map(function (role) {
        return '<option value="' + role + '"' + (role === user.role ? ' selected' : '') + '>' + role + '</option>';
      }).join('');
      return '<tr><td>' + esc(user.email) + '</td><td><select data-role-user="' + esc(user.id) + '">' + options + '</select></td><td class="muted">' + esc(user.created_at) + '</td></tr>';
    }).join('') + '</tbody></table>';
  document.querySelectorAll('select[data-role-user]').forEach(function (sel) {
    sel.onchange = function () { updateRole(sel.dataset.roleUser, sel.value); };
  });
}
async function updateRole(userId, role) {
  const data = await api('/api/users/' + userId + '/role', { method: 'PUT', body: JSON.stringify({ role: role }) });
  if (data) { toast('Role updated to ' + role); loadUsers(); }
}

var auditOffset = 0;
async function loadAudit(reset) {
  if (reset) auditOffset = 0;
  const params = new URLSearchParams();
  const action = document.getElementById('audit-action').value.trim();
  const actor = document.getElementById('audit-actor').value;
  const target = document.getElementById('audit-target').value.trim();
  const limit = Number(document.getElementById('audit-limit').value) || 50;
  if (action) params.set('action', action);
  if (actor) params.set('actor_type', actor);
  if (target) params.set('target_id', target);
  params.set('limit', String(limit));
  params.set('offset', String(auditOffset));
  const data = await api('/api/audit-logs?' + params.toString());
  if (!data) return;
  const start = data.total ? data.offset + 1 : 0;
  const end = Math.min(data.offset + data.items.length, data.total);
  const pager = '<div class="row" style="justify-content:space-between;margin-bottom:8px">'
    + '<span class="muted">Showing ' + start + '–' + end + ' of ' + data.total + '</span>'
    + '<span><button data-page="prev"' + (data.offset > 0 ? '' : ' disabled') + '>Previous</button> '
    + '<button data-page="next"' + (data.offset + limit < data.total ? '' : ' disabled') + '>Next</button></span></div>';
  document.getElementById('audit').innerHTML = pager
    + '<table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Before</th><th>After</th></tr></thead><tbody>'
    + data.items.map(function (row) {
      return '<tr><td class="muted">' + esc(row.created_at) + '</td><td>' + esc(row.actor_type) + ' ' + esc(row.actor_id) + '</td><td><strong>' + esc(row.action) + '</strong></td><td>' + esc(row.target_type) + ' ' + esc(row.target_id) + '</td><td><details><summary>' + (row.before_json ? 'before' : '-') + '</summary><code style="font-size:11px">' + esc(row.before_json ? JSON.stringify(row.before_json) : '') + '</code></details></td><td><details><summary>' + (row.after_json ? 'after' : '-') + '</summary><code style="font-size:11px">' + esc(row.after_json ? JSON.stringify(row.after_json) : '') + '</code></details></td></tr>';
    }).join('') + '</tbody></table>';
  document.querySelectorAll('button[data-page]').forEach(function (btn) {
    btn.onclick = function () {
      auditOffset = btn.dataset.page === 'next' ? auditOffset + limit : Math.max(auditOffset - limit, 0);
      loadAudit();
    };
  });
}

loadGroups();
</script>
</body></html>`
}
