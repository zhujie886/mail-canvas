const API_BASE = "https://api.mail.tm";
const STORAGE_KEY = "mail-canvas-v1";
const PERSONA_STORAGE_KEY = "mail-canvas-personas-v1";
const AUTO_REFRESH_MS = 20000;
const SMS_POLL_MS = 10000;

const state = {
  domains: [],
  mailboxes: [],
  activeMailboxId: null,
  activeMessageId: null,
  statusText: "就绪",
  statusTone: "ok",
};

const smsState = {
  messages: [],
  activeMessageId: null,
  updatedAt: null,
  config: null,
  statusText: "待连接",
  statusTone: "warn",
};

const personaState = {
  profiles: [],
  activeProfileId: null,
  statusText: "待生成",
  statusTone: "warn",
};

const refs = {
  savedMailboxCount: document.getElementById("savedMailboxCount"),
  cachedMessageCount: document.getElementById("cachedMessageCount"),
  statusBadge: document.getElementById("statusBadge"),
  createMailboxForm: document.getElementById("createMailboxForm"),
  fillRandomButton: document.getElementById("fillRandomButton"),
  addressPrefixInput: document.getElementById("addressPrefixInput"),
  domainSelect: document.getElementById("domainSelect"),
  passwordInput: document.getElementById("passwordInput"),
  loginMailboxForm: document.getElementById("loginMailboxForm"),
  loginAddressInput: document.getElementById("loginAddressInput"),
  loginPasswordInput: document.getElementById("loginPasswordInput"),
  importJsonButton: document.getElementById("importJsonButton"),
  exportWorkspaceButton: document.getElementById("exportWorkspaceButton"),
  exportMailboxButton: document.getElementById("exportMailboxButton"),
  jsonFileInput: document.getElementById("jsonFileInput"),
  refreshAllButton: document.getElementById("refreshAllButton"),
  refreshInboxButton: document.getElementById("refreshInboxButton"),
  deleteMessageButton: document.getElementById("deleteMessageButton"),
  downloadRawButton: document.getElementById("downloadRawButton"),
  mailboxList: document.getElementById("mailboxList"),
  activeMailboxTitle: document.getElementById("activeMailboxTitle"),
  mailboxMeta: document.getElementById("mailboxMeta"),
  messageList: document.getElementById("messageList"),
  readerContent: document.getElementById("readerContent"),
  readerPaper: document.getElementById("readerPaper"),
  storedSmsCount: document.getElementById("storedSmsCount"),
  smsNumberCount: document.getElementById("smsNumberCount"),
  smsStatusBadge: document.getElementById("smsStatusBadge"),
  refreshSmsConfigButton: document.getElementById("refreshSmsConfigButton"),
  tencentWebhookUrl: document.getElementById("tencentWebhookUrl"),
  alibabaReportWebhookUrl: document.getElementById("alibabaReportWebhookUrl"),
  alibabaInboundWebhookUrl: document.getElementById("alibabaInboundWebhookUrl"),
  genericWebhookUrl: document.getElementById("genericWebhookUrl"),
  copyTencentWebhookButton: document.getElementById("copyTencentWebhookButton"),
  copyAlibabaReportWebhookButton: document.getElementById("copyAlibabaReportWebhookButton"),
  copyAlibabaInboundWebhookButton: document.getElementById("copyAlibabaInboundWebhookButton"),
  copyGenericWebhookButton: document.getElementById("copyGenericWebhookButton"),
  smsConfigNotes: document.getElementById("smsConfigNotes"),
  exportSmsButton: document.getElementById("exportSmsButton"),
  refreshSmsButton: document.getElementById("refreshSmsButton"),
  smsMeta: document.getElementById("smsMeta"),
  smsMessageList: document.getElementById("smsMessageList"),
  downloadSmsButton: document.getElementById("downloadSmsButton"),
  deleteSmsButton: document.getElementById("deleteSmsButton"),
  clearSmsButton: document.getElementById("clearSmsButton"),
  smsReaderPaper: document.getElementById("smsReaderPaper"),
  smsReaderContent: document.getElementById("smsReaderContent"),
  personaCount: document.getElementById("personaCount"),
  personaStatusBadge: document.getElementById("personaStatusBadge"),
  generatePersonaButton: document.getElementById("generatePersonaButton"),
  generatePersonaBatchButton: document.getElementById("generatePersonaBatchButton"),
  exportPersonaButton: document.getElementById("exportPersonaButton"),
  clearPersonaButton: document.getElementById("clearPersonaButton"),
  personaList: document.getElementById("personaList"),
  personaPaper: document.getElementById("personaPaper"),
  personaContent: document.getElementById("personaContent"),
};

let refreshTimer = null;
let smsRefreshTimer = null;

function escapeHtml(text) {
  const node = document.createElement("div");
  node.textContent = text ?? "";
  return node.innerHTML;
}

function stripHtml(html) {
  const node = document.createElement("div");
  node.innerHTML = html || "";
  return node.textContent || node.innerText || "";
}

function createId() {
  return window.crypto?.randomUUID?.() || `mailbox-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function generateUsername(length = 12) {
  const first = "abcdefghijklmnopqrstuvwxyz";
  const alphabet = `${first}0123456789`;
  let value = first[Math.floor(Math.random() * first.length)];
  while (value.length < length) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return value;
}

function generatePassword(length = 20) {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let value = "";
  while (value.length < length) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return value;
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sampleItems(items, count) {
  const shuffled = [...items].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

const personaSeeds = {
  surnames: ["林", "周", "许", "顾", "沈", "苏", "程", "夏", "陆", "宋", "方", "白"],
  givenA: ["知", "予", "安", "言", "清", "明", "星", "雨", "宁", "景", "遥", "舟"],
  givenB: ["遥", "宁", "禾", "岚", "川", "歌", "序", "晨", "溪", "庭", "澄", "雅"],
  aliasLeft: ["harbor", "mist", "north", "cinder", "linen", "drift", "quiet", "amber"],
  aliasRight: ["atlas", "studio", "field", "orbit", "shore", "index", "frame", "paper"],
  cities: ["星港市", "云栖市", "临川市", "松屿市", "南汀市", "北岚市"],
  districts: ["长风区", "云河区", "松影区", "澄明区", "新栖区", "远桥区"],
  streets: ["栖云路", "长汀路", "澄海路", "银杉路", "晴川路", "知行路"],
  roles: ["产品研究员", "品牌策划师", "交互设计师", "数据标注主管", "内容编辑", "运营分析师"],
  companies: ["北辰数字实验室", "海岚内容社", "云汐创意工坊", "澄明研究所", "新屿品牌工作室", "微澜设计局"],
  schools: ["海岚大学", "星港文理学院", "云栖设计学院", "临川商学院", "北岚信息学院", "松屿艺术大学"],
  degrees: ["本科", "硕士"],
  majors: ["传播学", "交互设计", "信息管理", "数字媒体", "市场营销", "社会学"],
  skills: ["内容策划", "用户访谈", "Figma", "Excel", "Notion", "基础 SQL", "视觉排版", "活动执行"],
  languages: ["普通话", "英语", "粤语", "日语"],
  interests: ["城市散步", "摄影", "手账", "播客", "咖啡", "展览", "阅读", "羽毛球"],
  traits: ["做事细致", "沟通温和", "偏好长期主义", "喜欢归档整理", "对细节敏感", "擅长协调资源"],
};

function setStatus(text, tone = "ok") {
  state.statusText = text;
  state.statusTone = tone;
  refs.statusBadge.textContent = text;
  refs.statusBadge.className = "";
  refs.statusBadge.classList.add(`status-${tone}`);
}

function saveWorkspace() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: 1,
      activeMailboxId: state.activeMailboxId,
      activeMessageId: state.activeMessageId,
      mailboxes: state.mailboxes,
      savedAt: new Date().toISOString(),
    }),
  );
}

function loadWorkspace() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    state.mailboxes = Array.isArray(parsed.mailboxes) ? parsed.mailboxes : [];
    state.activeMailboxId = parsed.activeMailboxId || state.mailboxes[0]?.id || null;
    state.activeMessageId = parsed.activeMessageId || null;
  } catch (error) {
    console.error(error);
    setStatus("本地存储损坏，已忽略旧数据。", "warn");
  }
}

function savePersonas() {
  localStorage.setItem(
    PERSONA_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      activeProfileId: personaState.activeProfileId,
      profiles: personaState.profiles,
      savedAt: new Date().toISOString(),
    }),
  );
}

function loadPersonas() {
  const raw = localStorage.getItem(PERSONA_STORAGE_KEY);
  if (!raw) {
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    personaState.profiles = Array.isArray(parsed.profiles) ? parsed.profiles : [];
    personaState.activeProfileId =
      parsed.activeProfileId || personaState.profiles[0]?.id || null;
  } catch (error) {
    console.error(error);
    personaState.profiles = [];
    personaState.activeProfileId = null;
  }
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatDate(value) {
  if (!value) {
    return "未知时间";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function collectionItems(data) {
  if (Array.isArray(data)) {
    return data;
  }
  if (!data || typeof data !== "object") {
    return [];
  }
  for (const key of ["hydra:member", "member", "items"]) {
    if (Array.isArray(data[key])) {
      return data[key];
    }
  }
  return [];
}

async function api(path, { method = "GET", token, payload } = {}) {
  const headers = { Accept: "application/json" };
  const options = { method, headers };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (payload !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(`${API_BASE}${path}`, options);
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(data.detail || data.message || `HTTP ${response.status}`);
  }
  return data;
}

async function localApi(path, { method = "GET", payload } = {}) {
  const headers = { Accept: "application/json" };
  const options = { method, headers };
  if (payload !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(path, options);
  const text = await response.text();
  let data = {};

  if (text) {
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error(`本地服务返回了非 JSON 响应: ${text.slice(0, 120)}`);
    }
  }

  if (!response.ok) {
    throw new Error(data.error || data.message || `HTTP ${response.status}`);
  }

  return data;
}

function normalizeMailbox(mailbox) {
  return {
    id: mailbox.id || createId(),
    service: mailbox.service || "mail.tm",
    docs: mailbox.docs || "https://docs.mail.tm/",
    address: mailbox.address,
    password: mailbox.password,
    token: mailbox.token,
    accountId: mailbox.accountId || mailbox.account_id || null,
    createdAt: mailbox.createdAt || mailbox.created_at || new Date().toISOString(),
    addedAt: mailbox.addedAt || new Date().toISOString(),
    lastSyncedAt: mailbox.lastSyncedAt || null,
    domain: mailbox.domain || mailbox.address?.split("@")[1] || "",
    messages: Array.isArray(mailbox.messages) ? mailbox.messages : [],
  };
}

function upsertMailbox(mailbox) {
  const normalized = normalizeMailbox(mailbox);
  const index = state.mailboxes.findIndex((item) => item.address === normalized.address);
  if (index >= 0) {
    state.mailboxes[index] = {
      ...state.mailboxes[index],
      ...normalized,
      messages: normalized.messages.length ? normalized.messages : state.mailboxes[index].messages || [],
    };
    state.activeMailboxId = state.mailboxes[index].id;
  } else {
    state.mailboxes.unshift(normalized);
    state.activeMailboxId = normalized.id;
  }
  saveWorkspace();
}

function getActiveMailbox() {
  return state.mailboxes.find((item) => item.id === state.activeMailboxId) || null;
}

function getActiveMessage() {
  const mailbox = getActiveMailbox();
  return mailbox?.messages?.find((item) => item.id === state.activeMessageId) || null;
}

function countMessages() {
  return state.mailboxes.reduce((total, mailbox) => total + (mailbox.messages?.length || 0), 0);
}

function formatSender(message) {
  const from = message.from || {};
  if (from.name) {
    return `${from.name} <${from.address || "unknown@unknown"}>`;
  }
  return from.address || "unknown@unknown";
}

function syncTimer() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }
  if (!getActiveMailbox()) {
    refreshTimer = null;
    return;
  }
  refreshTimer = setInterval(() => refreshActiveMailbox({ silent: true }), AUTO_REFRESH_MS);
}

function renderStats() {
  refs.savedMailboxCount.textContent = String(state.mailboxes.length);
  refs.cachedMessageCount.textContent = String(countMessages());
}

function renderMailboxList() {
  refs.mailboxList.innerHTML = "";
  if (!state.mailboxes.length) {
    refs.mailboxList.className = "mailbox-list empty-state";
    refs.mailboxList.textContent = "还没有保存任何邮箱。可以直接导入当前目录下的 new_mailbox.json。";
    return;
  }

  refs.mailboxList.className = "mailbox-list";
  for (const mailbox of state.mailboxes) {
    const card = document.createElement("article");
    const unread = mailbox.messages?.filter((item) => item.seen === false).length || 0;
    card.className = "mailbox-card";
    card.innerHTML = `
      <button class="mailbox-select ${mailbox.id === state.activeMailboxId ? "active" : ""}" type="button" data-mailbox-id="${escapeHtml(mailbox.id)}">
        <div class="mailbox-title">
          <strong>${escapeHtml(mailbox.address)}</strong>
          <span>${escapeHtml(mailbox.domain)}</span>
        </div>
        <div class="mailbox-caption">密码：${escapeHtml(mailbox.password)}</div>
        <div class="mailbox-actions">
          <span class="mailbox-pill">邮件 ${mailbox.messages?.length || 0}</span>
          <span class="mailbox-pill">未读 ${unread}</span>
          <span class="mailbox-pill">同步 ${escapeHtml(formatDate(mailbox.lastSyncedAt))}</span>
        </div>
      </button>
      <div class="mailbox-actions mailbox-card-actions">
        <button class="ghost-button" type="button" data-action="sync" data-mailbox-id="${escapeHtml(mailbox.id)}">同步</button>
        <button class="ghost-button" type="button" data-action="export" data-mailbox-id="${escapeHtml(mailbox.id)}">导出</button>
        <button class="danger-button" type="button" data-action="remove" data-mailbox-id="${escapeHtml(mailbox.id)}">删除</button>
      </div>
    `;
    refs.mailboxList.append(card);
  }
}

function renderMailboxMeta() {
  const mailbox = getActiveMailbox();
  if (!mailbox) {
    refs.activeMailboxTitle.textContent = "请选择一个邮箱";
    refs.mailboxMeta.className = "mailbox-meta empty-meta";
    refs.mailboxMeta.textContent = "选中左侧邮箱后，这里会显示账号信息、同步时间和缓存状态。";
    return;
  }

  refs.activeMailboxTitle.textContent = mailbox.address;
  refs.mailboxMeta.className = "mailbox-meta";
  refs.mailboxMeta.innerHTML = `
    <span class="mailbox-pill">账号 ID ${escapeHtml(mailbox.accountId || "未记录")}</span>
    <span class="mailbox-pill">创建时间 ${escapeHtml(formatDate(mailbox.createdAt))}</span>
    <span class="mailbox-pill">最近同步 ${escapeHtml(formatDate(mailbox.lastSyncedAt))}</span>
    <span class="mailbox-pill">本地持久化已开启</span>
    <span class="mailbox-pill"><a href="${escapeHtml(mailbox.docs)}" target="_blank" rel="noopener noreferrer">Mail.tm 文档</a></span>
  `;
}

function renderMessageList() {
  const mailbox = getActiveMailbox();
  refs.messageList.innerHTML = "";
  if (!mailbox) {
    refs.messageList.className = "message-list empty-state";
    refs.messageList.textContent = "先从左侧选择一个邮箱。";
    return;
  }
  if (!mailbox.messages?.length) {
    refs.messageList.className = "message-list empty-state";
    refs.messageList.textContent = "这个邮箱还没有缓存邮件，点击刷新当前邮箱即可同步。";
    return;
  }

  refs.messageList.className = "message-list";
  for (const message of mailbox.messages) {
    const item = document.createElement("article");
    item.className = "message-item";
    item.innerHTML = `
      <button class="message-select ${message.id === state.activeMessageId ? "active" : ""}" type="button" data-message-id="${escapeHtml(message.id)}">
        <div class="message-subject">
          <strong>${escapeHtml(message.subject || "(无主题)")}</strong>
          <span class="mailbox-pill ${message.seen ? "badge-read" : "badge-unread"}">${message.seen ? "已读" : "未读"}</span>
        </div>
        <div class="message-preview">${escapeHtml(message.intro || message.text || "(没有摘要)")}</div>
        <div class="message-meta">
          <span class="message-pill">${escapeHtml(formatSender(message))}</span>
          <span class="message-pill">${escapeHtml(formatDate(message.createdAt))}</span>
          <span class="message-pill">${message.hasAttachments ? "有附件" : "无附件"}</span>
        </div>
      </button>
    `;
    refs.messageList.append(item);
  }
}

function renderReader() {
  const mailbox = getActiveMailbox();
  const message = getActiveMessage();
  if (!mailbox || !message) {
    refs.readerPaper.classList.add("empty-paper");
    refs.readerContent.innerHTML = "选中一封邮件后，正文会显示在这里，并保存在浏览器本地存储中。";
    return;
  }

  refs.readerPaper.classList.remove("empty-paper");
  const body = (message.text || stripHtml(message.html?.[0] || "") || "(正文为空)").trim();
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  refs.readerContent.innerHTML = `
    <header class="reader-header">
      <h3>${escapeHtml(message.subject || "(无主题)")}</h3>
      <div class="reader-details">
        <div><strong>发件人：</strong>${escapeHtml(formatSender(message))}</div>
        <div><strong>收件时间：</strong>${escapeHtml(formatDate(message.createdAt))}</div>
        <div><strong>当前邮箱：</strong>${escapeHtml(mailbox.address)}</div>
      </div>
    </header>
    <div class="reader-body"><pre>${escapeHtml(body)}</pre></div>
    ${
      attachments.length
        ? `<section class="attachment-list">${attachments
            .map(
              (attachment, index) => `
                <button class="attachment-button" type="button" data-attachment-index="${index}">
                  <span>${escapeHtml(attachment.filename || "未命名附件")}</span>
                  <span>${escapeHtml(attachment.contentType || "application/octet-stream")}</span>
                </button>
              `,
            )
            .join("")}</section>`
        : ""
    }
  `;
}

function render() {
  renderStats();
  renderMailboxList();
  renderMailboxMeta();
  renderMessageList();
  renderReader();
  syncTimer();
}

function mergeMessages(existing, incoming) {
  const map = new Map(existing.map((item) => [item.id, item]));
  return incoming
    .map((message) => ({ ...map.get(message.id), ...message }))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

async function fetchDomains() {
  try {
    const response = await api("/domains");
    state.domains = collectionItems(response).filter(
      (item) => item.domain && item.isActive && !item.isPrivate,
    );
    refs.domainSelect.innerHTML = "";
    if (!state.domains.length) {
      refs.domainSelect.innerHTML = '<option value="">没有可用域名</option>';
      setStatus("没有拉到可用域名。", "warn");
      return;
    }
    for (const item of state.domains) {
      const option = document.createElement("option");
      option.value = item.domain;
      option.textContent = item.domain;
      refs.domainSelect.append(option);
    }
  } catch (error) {
    console.error(error);
    setStatus(`域名加载失败：${error.message}`, "error");
  }
}

async function createMailbox(event) {
  event.preventDefault();
  const domain = refs.domainSelect.value.trim();
  if (!domain) {
    setStatus("当前没有可创建的新域名。", "warn");
    return;
  }

  const prefix = refs.addressPrefixInput.value.trim() || generateUsername();
  const password = refs.passwordInput.value.trim() || generatePassword();
  const address = `${prefix}@${domain}`;

  try {
    setStatus(`正在创建 ${address}`, "ok");
    const account = await api("/accounts", {
      method: "POST",
      payload: { address, password },
    });
    const token = await api("/token", {
      method: "POST",
      payload: { address, password },
    });

    upsertMailbox({
      address,
      password,
      token: token.token,
      accountId: account.id,
      createdAt: account.createdAt,
      domain,
      messages: [],
    });

    refs.createMailboxForm.reset();
    refs.passwordInput.value = generatePassword();
    render();
    setStatus(`邮箱 ${address} 已创建`, "ok");
    await refreshActiveMailbox({ silent: true, forceSelectNewest: true });
  } catch (error) {
    console.error(error);
    setStatus(`创建失败：${error.message}`, "error");
  }
}

async function loginMailboxWithCredentials({ address, password, existingMeta = {} }) {
  try {
    setStatus(`正在登录 ${address}`, "ok");
    const token = await api("/token", {
      method: "POST",
      payload: { address, password },
    });

    upsertMailbox({
      ...existingMeta,
      address,
      password,
      token: token.token,
      domain: address.split("@")[1] || "",
    });
    render();
    setStatus(`邮箱 ${address} 已加入工作区`, "ok");
    await refreshActiveMailbox({ silent: true, forceSelectNewest: true });
  } catch (error) {
    console.error(error);
    setStatus(`登录失败：${error.message}`, "error");
  }
}

async function loginMailbox(event) {
  event.preventDefault();
  const address = refs.loginAddressInput.value.trim();
  const password = refs.loginPasswordInput.value.trim();
  if (!address || !password) {
    return;
  }
  await loginMailboxWithCredentials({ address, password });
  refs.loginMailboxForm.reset();
}

async function refreshMailbox(mailboxId, { silent = false, forceSelectNewest = false } = {}) {
  const mailbox = state.mailboxes.find((item) => item.id === mailboxId);
  if (!mailbox) {
    return;
  }

  try {
    if (!silent) {
      setStatus(`正在同步 ${mailbox.address}`, "ok");
    }
    const response = await api("/messages", { token: mailbox.token });
    const summaries = collectionItems(response);
    mailbox.messages = mergeMessages(mailbox.messages || [], summaries);
    mailbox.lastSyncedAt = new Date().toISOString();

    if (forceSelectNewest || !mailbox.messages.some((item) => item.id === state.activeMessageId)) {
      state.activeMessageId = mailbox.messages[0]?.id || null;
      state.activeMailboxId = mailbox.id;
    }

    saveWorkspace();
    render();

    if (state.activeMessageId) {
      await loadMessageDetail(mailbox.id, state.activeMessageId, { silent: true });
    }

    if (!silent) {
      setStatus(`已同步 ${mailbox.address}`, "ok");
    }
  } catch (error) {
    console.error(error);
    setStatus(`同步失败：${error.message}`, "error");
  }
}

async function refreshActiveMailbox(options = {}) {
  const mailbox = getActiveMailbox();
  if (!mailbox) {
    setStatus("当前没有选中的邮箱。", "warn");
    return;
  }
  await refreshMailbox(mailbox.id, options);
}

async function refreshAllMailboxes() {
  if (!state.mailboxes.length) {
    setStatus("没有需要同步的邮箱。", "warn");
    return;
  }

  for (const mailbox of state.mailboxes) {
    await refreshMailbox(mailbox.id, { silent: true });
  }
  setStatus("全部邮箱同步完成", "ok");
}

async function loadMessageDetail(mailboxId, messageId, { silent = false } = {}) {
  const mailbox = state.mailboxes.find((item) => item.id === mailboxId);
  if (!mailbox) {
    return;
  }
  const summary = mailbox.messages.find((item) => item.id === messageId);
  if (!summary) {
    return;
  }

  try {
    if (!silent) {
      setStatus("正在读取邮件正文", "ok");
    }
    const detail = await api(`/messages/${messageId}`, { token: mailbox.token });
    mailbox.messages = mailbox.messages.map((item) =>
      item.id === messageId ? { ...item, ...detail, seen: true } : item,
    );
    mailbox.lastSyncedAt = new Date().toISOString();
    state.activeMailboxId = mailboxId;
    state.activeMessageId = messageId;
    saveWorkspace();
    render();
    if (!silent) {
      setStatus("正文已加载", "ok");
    }
  } catch (error) {
    console.error(error);
    setStatus(`读取失败：${error.message}`, "error");
  }
}

async function deleteActiveMessage() {
  const mailbox = getActiveMailbox();
  const message = getActiveMessage();
  if (!mailbox || !message) {
    setStatus("没有可删除的邮件。", "warn");
    return;
  }

  try {
    await api(`/messages/${message.id}`, {
      method: "DELETE",
      token: mailbox.token,
    });
    mailbox.messages = mailbox.messages.filter((item) => item.id !== message.id);
    state.activeMessageId = mailbox.messages[0]?.id || null;
    saveWorkspace();
    render();
    setStatus("邮件已删除", "ok");
  } catch (error) {
    console.error(error);
    setStatus(`删除失败：${error.message}`, "error");
  }
}

function downloadActiveMessage() {
  const mailbox = getActiveMailbox();
  const message = getActiveMessage();
  if (!mailbox || !message) {
    setStatus("没有可下载的正文。", "warn");
    return;
  }

  const text = message.text || stripHtml(message.html?.[0] || "");
  if (!text) {
    setStatus("这封邮件正文为空。", "warn");
    return;
  }

  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${mailbox.address.replace(/[@.]/g, "_")}_${message.id}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus("正文下载已开始", "ok");
}

async function downloadAttachment(index) {
  const mailbox = getActiveMailbox();
  const message = getActiveMessage();
  const attachment = message?.attachments?.[index];
  if (!mailbox || !attachment?.downloadUrl) {
    return;
  }

  try {
    const response = await fetch(attachment.downloadUrl, {
      headers: { Authorization: `Bearer ${mailbox.token}` },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = attachment.filename || "attachment";
    link.click();
    URL.revokeObjectURL(url);
    setStatus(`附件 ${attachment.filename || ""} 已开始下载`, "ok");
  } catch (error) {
    console.error(error);
    setStatus(`附件下载失败：${error.message}`, "error");
  }
}

function exportWorkspace() {
  downloadJson("mail-canvas-workspace.json", {
    version: 1,
    exportedAt: new Date().toISOString(),
    activeMailboxId: state.activeMailboxId,
    activeMessageId: state.activeMessageId,
    mailboxes: state.mailboxes,
  });
  setStatus("全部工作区已导出", "ok");
}

function exportActiveMailbox() {
  const mailbox = getActiveMailbox();
  if (!mailbox) {
    setStatus("没有可导出的邮箱。", "warn");
    return;
  }
  downloadJson(`${mailbox.address.replace(/[@.]/g, "_")}.json`, mailbox);
  setStatus(`已导出 ${mailbox.address}`, "ok");
}

function removeMailbox(mailboxId) {
  const mailbox = state.mailboxes.find((item) => item.id === mailboxId);
  if (!mailbox) {
    return;
  }
  if (!window.confirm(`确认删除本地保存的邮箱 ${mailbox.address} 吗？`)) {
    return;
  }
  state.mailboxes = state.mailboxes.filter((item) => item.id !== mailboxId);
  if (state.activeMailboxId === mailboxId) {
    state.activeMailboxId = state.mailboxes[0]?.id || null;
    state.activeMessageId = state.mailboxes[0]?.messages?.[0]?.id || null;
  }
  saveWorkspace();
  render();
  setStatus(`${mailbox.address} 已从本地删除`, "ok");
}

async function importJson(file) {
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed.mailboxes)) {
      state.mailboxes = parsed.mailboxes.map((item) => normalizeMailbox(item));
      state.activeMailboxId = parsed.activeMailboxId || state.mailboxes[0]?.id || null;
      state.activeMessageId = parsed.activeMessageId || state.mailboxes[0]?.messages?.[0]?.id || null;
      saveWorkspace();
      render();
      setStatus("工作区 JSON 已导入", "ok");
      return;
    }
    if (parsed.address && parsed.password) {
      await loginMailboxWithCredentials({
        address: parsed.address,
        password: parsed.password,
        existingMeta: parsed,
      });
      return;
    }
    throw new Error("JSON 格式不支持");
  } catch (error) {
    console.error(error);
    setStatus(`导入失败：${error.message}`, "error");
  } finally {
    refs.jsonFileInput.value = "";
  }
}

async function tryAutoImportLocalMailbox() {
  if (state.mailboxes.length) {
    return;
  }

  try {
    const response = await fetch("./new_mailbox.json", { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const parsed = await response.json();
    if (parsed.address && parsed.password) {
      setStatus("检测到 new_mailbox.json，正在自动导入", "ok");
      await loginMailboxWithCredentials({
        address: parsed.address,
        password: parsed.password,
        existingMeta: parsed,
      });
    }
  } catch (error) {
    console.warn("Auto import skipped", error);
  }
}

function setSmsStatus(text, tone = "ok") {
  smsState.statusText = text;
  smsState.statusTone = tone;
  refs.smsStatusBadge.textContent = text;
  refs.smsStatusBadge.className = "";
  refs.smsStatusBadge.classList.add(`status-${tone}`);
}

function getActiveSmsMessage() {
  return smsState.messages.find((item) => item.id === smsState.activeMessageId) || null;
}

function countSmsNumbers() {
  return new Set(
    smsState.messages
      .map((item) => item.phoneNumber || item.sender || "")
      .filter(Boolean),
  ).size;
}

function renderSmsStats() {
  refs.storedSmsCount.textContent = String(smsState.messages.length);
  refs.smsNumberCount.textContent = String(countSmsNumbers());
}

function renderSmsConfig() {
  if (!smsState.config) {
    refs.tencentWebhookUrl.textContent = "未连接到本地短信服务";
    refs.alibabaReportWebhookUrl.textContent = "未连接到本地短信服务";
    refs.alibabaInboundWebhookUrl.textContent = "未连接到本地短信服务";
    refs.genericWebhookUrl.textContent = "未连接到本地短信服务";
    refs.smsConfigNotes.className = "sms-note-list empty-state";
    refs.smsConfigNotes.textContent = "启动 serve_mail_canvas.py 后，这里会显示平台回调地址。";
    return;
  }

  refs.tencentWebhookUrl.textContent = smsState.config.tencentCloudReplyWebhook || "";
  refs.alibabaReportWebhookUrl.textContent =
    smsState.config.alibabaCloudReportWebhook || "";
  refs.alibabaInboundWebhookUrl.textContent =
    smsState.config.alibabaCloudInboundWebhook || "";
  refs.genericWebhookUrl.textContent = smsState.config.genericWebhook || "";

  const notes = Array.isArray(smsState.config.notes) ? smsState.config.notes : [];
  refs.smsConfigNotes.className = "sms-note-list";
  refs.smsConfigNotes.innerHTML = notes.length
    ? notes.map((item) => `<div class="sms-note">${escapeHtml(item)}</div>`).join("")
    : '<div class="sms-note">当前没有额外说明。</div>';
}

function renderSmsMeta() {
  if (!smsState.messages.length) {
    refs.smsMeta.className = "mailbox-meta empty-meta";
    refs.smsMeta.textContent = "收到平台回调后，短信会自动保存在本地 sms_workspace.json。";
    return;
  }

  const providers = new Set(
    smsState.messages
      .map((item) => item.providerLabel || item.provider || "")
      .filter(Boolean),
  );

  refs.smsMeta.className = "mailbox-meta";
  refs.smsMeta.innerHTML = `
    <span class="mailbox-pill">短信 ${smsState.messages.length} 条</span>
    <span class="mailbox-pill">号码 ${countSmsNumbers()} 个</span>
    <span class="mailbox-pill">平台 ${providers.size} 个</span>
    <span class="mailbox-pill">最近写入 ${escapeHtml(formatDate(smsState.updatedAt))}</span>
  `;
}

function renderSmsList() {
  refs.smsMessageList.innerHTML = "";

  if (!smsState.messages.length) {
    refs.smsMessageList.className = "message-list empty-state";
    refs.smsMessageList.textContent = "还没有收到任何短信回调。";
    return;
  }

  refs.smsMessageList.className = "message-list";
  for (const message of smsState.messages) {
    const item = document.createElement("article");
    item.className = "message-item";
    item.innerHTML = `
      <button class="message-select ${message.id === smsState.activeMessageId ? "active" : ""}" type="button" data-sms-message-id="${escapeHtml(message.id)}">
        <div class="message-subject">
          <strong>${escapeHtml(message.phoneNumber || message.sender || "未标记号码")}</strong>
          <span class="mailbox-pill">${escapeHtml(message.providerLabel || message.provider || "SMS")}</span>
        </div>
        <div class="message-preview">${escapeHtml(message.text || "(空短信)")}</div>
        <div class="message-meta">
          <span class="message-pill">${escapeHtml(formatDate(message.receivedAt))}</span>
          <span class="message-pill">${escapeHtml(message.receiver || message.signature || "未记录通道")}</span>
        </div>
      </button>
    `;
    refs.smsMessageList.append(item);
  }
}

function renderSmsReader() {
  const message = getActiveSmsMessage();
  if (!message) {
    refs.smsReaderPaper.classList.add("empty-paper");
    refs.smsReaderContent.innerHTML = "当短信平台把回调推送到本服务后，短信正文会显示在这里。";
    return;
  }

  refs.smsReaderPaper.classList.remove("empty-paper");
  refs.smsReaderContent.innerHTML = `
    <header class="reader-header">
      <h3>${escapeHtml(message.phoneNumber || message.sender || "未标记号码")}</h3>
      <div class="reader-details">
        <div><strong>平台：</strong>${escapeHtml(message.providerLabel || message.provider || "SMS")}</div>
        <div><strong>接收时间：</strong>${escapeHtml(formatDate(message.receivedAt))}</div>
        <div><strong>发送方：</strong>${escapeHtml(message.sender || "未记录")}</div>
        <div><strong>通道/签名：</strong>${escapeHtml(message.receiver || message.signature || "未记录")}</div>
        <div><strong>消息 ID：</strong>${escapeHtml(message.providerMessageId || message.id)}</div>
      </div>
    </header>
    <div class="reader-body"><pre>${escapeHtml(message.text || "(空短信)")}</pre></div>
  `;
}

function renderSmsSection() {
  renderSmsStats();
  renderSmsConfig();
  renderSmsMeta();
  renderSmsList();
  renderSmsReader();
  syncSmsTimer();
}

function syncSmsTimer() {
  if (smsRefreshTimer) {
    clearInterval(smsRefreshTimer);
  }
  smsRefreshTimer = setInterval(() => {
    fetchSmsInbox({ silent: true });
  }, SMS_POLL_MS);
}

async function fetchSmsConfig() {
  try {
    smsState.config = await localApi("/api/sms/config");
    renderSmsConfig();
    if (smsState.statusText === "待连接") {
      setSmsStatus("短信服务已连接", "ok");
    }
  } catch (error) {
    console.error(error);
    setSmsStatus(`短信配置读取失败：${error.message}`, "error");
    renderSmsConfig();
  }
}

async function fetchSmsInbox({ silent = false } = {}) {
  try {
    const data = await localApi("/api/sms/inbox");
    smsState.messages = Array.isArray(data.messages) ? data.messages : [];
    smsState.updatedAt = data.updatedAt || null;
    if (!smsState.messages.some((item) => item.id === smsState.activeMessageId)) {
      smsState.activeMessageId = smsState.messages[0]?.id || null;
    }
    renderSmsSection();
    if (!silent) {
      setSmsStatus(`短信已同步，共 ${smsState.messages.length} 条`, "ok");
    }
  } catch (error) {
    console.error(error);
    setSmsStatus(`短信读取失败：${error.message}`, "error");
  }
}

async function copyText(value, label) {
  if (!value) {
    return;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const input = document.createElement("textarea");
      input.value = value;
      document.body.append(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setSmsStatus(`${label}已复制`, "ok");
  } catch (error) {
    console.error(error);
    setSmsStatus(`复制失败：${error.message}`, "error");
  }
}

function exportSmsWorkspace() {
  downloadJson("sms-workspace.json", {
    version: 1,
    exportedAt: new Date().toISOString(),
    updatedAt: smsState.updatedAt,
    messages: smsState.messages,
  });
  setSmsStatus("短信工作区已导出", "ok");
}

function downloadActiveSmsMessage() {
  const message = getActiveSmsMessage();
  if (!message) {
    setSmsStatus("没有可下载的短信。", "warn");
    return;
  }

  const blob = new Blob([message.text || ""], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(message.phoneNumber || "sms").replace(/[^\w+]/g, "_")}_${message.id}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  setSmsStatus("短信下载已开始", "ok");
}

async function deleteActiveSmsMessage() {
  const message = getActiveSmsMessage();
  if (!message) {
    setSmsStatus("没有可删除的短信。", "warn");
    return;
  }

  try {
    await localApi(`/api/sms/messages/${encodeURIComponent(message.id)}`, {
      method: "DELETE",
    });
    smsState.messages = smsState.messages.filter((item) => item.id !== message.id);
    smsState.activeMessageId = smsState.messages[0]?.id || null;
    renderSmsSection();
    setSmsStatus("短信已删除", "ok");
  } catch (error) {
    console.error(error);
    setSmsStatus(`删除短信失败：${error.message}`, "error");
  }
}

async function clearSmsMessages() {
  if (!window.confirm("确认清空本地保存的全部短信吗？")) {
    return;
  }

  try {
    await localApi("/api/sms/messages/clear", { method: "POST" });
    smsState.messages = [];
    smsState.activeMessageId = null;
    smsState.updatedAt = new Date().toISOString();
    renderSmsSection();
    setSmsStatus("短信已清空", "ok");
  } catch (error) {
    console.error(error);
    setSmsStatus(`清空失败：${error.message}`, "error");
  }
}

function handleSmsMessageClick(event) {
  const target = event.target.closest("[data-sms-message-id]");
  if (!target) {
    return;
  }
  smsState.activeMessageId = target.dataset.smsMessageId;
  renderSmsSection();
}

function setPersonaStatus(text, tone = "ok") {
  personaState.statusText = text;
  personaState.statusTone = tone;
  refs.personaStatusBadge.textContent = text;
  refs.personaStatusBadge.className = "";
  refs.personaStatusBadge.classList.add(`status-${tone}`);
}

function getActivePersona() {
  return personaState.profiles.find((item) => item.id === personaState.activeProfileId) || null;
}

function generatePersona() {
  const surname = randomItem(personaSeeds.surnames);
  const givenName = `${randomItem(personaSeeds.givenA)}${randomItem(personaSeeds.givenB)}`;
  const fullName = `${surname}${givenName}`;
  const alias = `${randomItem(personaSeeds.aliasLeft)}.${randomItem(personaSeeds.aliasRight)}${randomInt(12, 98)}`;
  const currentCity = randomItem(personaSeeds.cities);
  const hometown = randomItem(personaSeeds.cities);
  const role = randomItem(personaSeeds.roles);
  const company = randomItem(personaSeeds.companies);
  const degree = randomItem(personaSeeds.degrees);
  const major = randomItem(personaSeeds.majors);
  const school = randomItem(personaSeeds.schools);
  const birthYear = randomInt(1992, 2002);
  const undergraduateStart = birthYear + 18;
  const undergraduateEnd = undergraduateStart + 4;
  const masterEnd = undergraduateEnd + 3;
  const skillSet = sampleItems(personaSeeds.skills, 4);
  const interests = sampleItems(personaSeeds.interests, 3);
  const languages = sampleItems(personaSeeds.languages, 2);
  const traits = sampleItems(personaSeeds.traits, 2);
  const address = `${currentCity}${randomItem(personaSeeds.districts)}${randomItem(personaSeeds.streets)} ${randomInt(18, 188)} 号`;
  const createdAt = new Date().toISOString();

  return {
    id: createId(),
    kind: "fictional-demo-persona",
    notice: "虚构资料，仅供演示、测试和界面占位使用",
    createdAt,
    fullName,
    alias,
    role,
    company,
    birthDate: `${birthYear}-${String(randomInt(1, 12)).padStart(2, "0")}-${String(randomInt(1, 28)).padStart(2, "0")}`,
    hometown,
    currentCity,
    address,
    safeEmail: `${alias}@example.test`,
    safePhone: `+86-000-${randomInt(1000, 9999)}-${randomInt(1000, 9999)}`,
    education:
      degree === "硕士"
        ? [
            {
              school: randomItem(personaSeeds.schools),
              degree: "本科",
              major: randomItem(personaSeeds.majors),
              startYear: undergraduateStart,
              endYear: undergraduateEnd,
            },
            {
              school,
              degree,
              major,
              startYear: undergraduateEnd,
              endYear: masterEnd,
            },
          ]
        : [
            {
              school,
              degree,
              major,
              startYear: undergraduateStart,
              endYear: undergraduateEnd,
            },
          ],
    experience: [
      {
        company,
        role,
        startYear: degree === "硕士" ? masterEnd : undergraduateEnd,
        endYear: "至今",
      },
      {
        company: randomItem(personaSeeds.companies),
        role: randomItem(personaSeeds.roles),
        startYear: degree === "硕士" ? masterEnd - 2 : undergraduateEnd - 2,
        endYear: degree === "硕士" ? masterEnd : undergraduateEnd,
      },
    ],
    skills: skillSet,
    languages,
    interests,
    traits,
    socials: {
      profileId: `demo_${alias.replace(/\./g, "_")}`,
      portfolio: `https://${alias}.example.test`,
      note: "所有链接均为演示占位地址",
    },
    bio: `${fullName} 是一位用于演示和测试的虚构人物，当前以 ${currentCity} 为常驻城市，从事 ${role} 相关工作，擅长 ${skillSet.slice(0, 2).join("、")}，平时偏好 ${interests.join("、")}。`,
  };
}

function renderPersonaStats() {
  refs.personaCount.textContent = String(personaState.profiles.length);
}

function renderPersonaList() {
  refs.personaList.innerHTML = "";
  if (!personaState.profiles.length) {
    refs.personaList.className = "mailbox-list empty-state";
    refs.personaList.textContent = "还没有生成任何虚构人物。";
    return;
  }

  refs.personaList.className = "mailbox-list";
  for (const profile of personaState.profiles) {
    const card = document.createElement("article");
    card.className = "persona-card";
    card.innerHTML = `
      <button class="persona-select ${profile.id === personaState.activeProfileId ? "active" : ""}" type="button" data-persona-id="${escapeHtml(profile.id)}">
        <div class="persona-title">
          <strong>${escapeHtml(profile.fullName)}</strong>
          <span class="mailbox-pill">虚构</span>
        </div>
        <div class="persona-caption">
          ${escapeHtml(profile.role)} · ${escapeHtml(profile.currentCity)}
        </div>
        <div class="mailbox-actions">
          <span class="mailbox-pill">${escapeHtml(profile.safeEmail)}</span>
          <span class="mailbox-pill">${escapeHtml(profile.safePhone)}</span>
        </div>
      </button>
    `;
    refs.personaList.append(card);
  }
}

function renderPersonaPaper() {
  const profile = getActivePersona();
  if (!profile) {
    refs.personaPaper.classList.add("empty-paper");
    refs.personaContent.innerHTML = "生成虚构人物后，完整资料会显示在这里。";
    return;
  }

  refs.personaPaper.classList.remove("empty-paper");
  refs.personaContent.innerHTML = `
    <header class="reader-header">
      <h3>${escapeHtml(profile.fullName)}</h3>
      <div class="reader-details">
        <div><strong>状态：</strong>${escapeHtml(profile.notice)}</div>
        <div><strong>角色：</strong>${escapeHtml(profile.role)} @ ${escapeHtml(profile.company)}</div>
        <div><strong>生成时间：</strong>${escapeHtml(formatDate(profile.createdAt))}</div>
      </div>
    </header>

    <section class="persona-section">
      <h4>基础身份</h4>
      <div class="persona-grid-list">
        <div class="persona-row"><strong>别名</strong><span>${escapeHtml(profile.alias)}</span></div>
        <div class="persona-row"><strong>生日</strong><span>${escapeHtml(profile.birthDate)}</span></div>
        <div class="persona-row"><strong>籍贯</strong><span>${escapeHtml(profile.hometown)}</span></div>
        <div class="persona-row"><strong>常驻城市</strong><span>${escapeHtml(profile.currentCity)}</span></div>
        <div class="persona-row"><strong>地址</strong><span>${escapeHtml(profile.address)}</span></div>
      </div>
    </section>

    <section class="persona-section">
      <h4>联系方式</h4>
      <div class="persona-grid-list">
        <div class="persona-row"><strong>邮箱</strong><span>${escapeHtml(profile.safeEmail)}</span></div>
        <div class="persona-row"><strong>手机</strong><span>${escapeHtml(profile.safePhone)}</span></div>
        <div class="persona-row"><strong>资料 ID</strong><span>${escapeHtml(profile.socials.profileId)}</span></div>
        <div class="persona-row"><strong>作品链接</strong><span>${escapeHtml(profile.socials.portfolio)}</span></div>
      </div>
    </section>

    <section class="persona-section">
      <h4>教育经历</h4>
      <div class="persona-grid-list">
        ${profile.education
          .map(
            (item) => `
              <div class="persona-row"><strong>${escapeHtml(String(item.startYear))} - ${escapeHtml(String(item.endYear))}</strong><span>${escapeHtml(item.school)} · ${escapeHtml(item.degree)} · ${escapeHtml(item.major)}</span></div>
            `,
          )
          .join("")}
      </div>
    </section>

    <section class="persona-section">
      <h4>经历</h4>
      <div class="persona-grid-list">
        ${profile.experience
          .map(
            (item) => `
              <div class="persona-row"><strong>${escapeHtml(String(item.startYear))} - ${escapeHtml(String(item.endYear))}</strong><span>${escapeHtml(item.company)} · ${escapeHtml(item.role)}</span></div>
            `,
          )
          .join("")}
      </div>
    </section>

    <section class="persona-section">
      <h4>技能与兴趣</h4>
      <div class="tag-list">
        ${profile.skills.map((item) => `<span class="mailbox-pill">${escapeHtml(item)}</span>`).join("")}
        ${profile.languages.map((item) => `<span class="mailbox-pill">${escapeHtml(item)}</span>`).join("")}
        ${profile.interests.map((item) => `<span class="mailbox-pill">${escapeHtml(item)}</span>`).join("")}
      </div>
    </section>

    <section class="persona-section">
      <h4>人物摘要</h4>
      <div class="reader-body"><pre>${escapeHtml(profile.bio)}</pre></div>
      <div class="tag-list" style="margin-top: 16px;">
        ${profile.traits.map((item) => `<span class="mailbox-pill">${escapeHtml(item)}</span>`).join("")}
      </div>
    </section>
  `;
}

function renderPersonaSection() {
  renderPersonaStats();
  renderPersonaList();
  renderPersonaPaper();
}

function addPersonas(count) {
  const generated = Array.from({ length: count }, () => generatePersona());
  personaState.profiles.unshift(...generated);
  personaState.activeProfileId = generated[0]?.id || personaState.activeProfileId;
  savePersonas();
  renderPersonaSection();
  setPersonaStatus(`已生成 ${generated.length} 个虚构人物`, "ok");
}

function exportPersonas() {
  downloadJson("persona-workspace.json", {
    version: 1,
    exportedAt: new Date().toISOString(),
    profiles: personaState.profiles,
  });
  setPersonaStatus("人物资料已导出", "ok");
}

function clearPersonas() {
  if (!window.confirm("确认清空本地保存的全部虚构人物资料吗？")) {
    return;
  }
  personaState.profiles = [];
  personaState.activeProfileId = null;
  savePersonas();
  renderPersonaSection();
  setPersonaStatus("人物资料已清空", "ok");
}

function handlePersonaClick(event) {
  const target = event.target.closest("[data-persona-id]");
  if (!target) {
    return;
  }
  personaState.activeProfileId = target.dataset.personaId;
  savePersonas();
  renderPersonaSection();
}

function handleMailboxClick(event) {
  const action = event.target.closest("[data-action]");
  if (action) {
    const mailboxId = action.dataset.mailboxId;
    if (action.dataset.action === "sync") {
      refreshMailbox(mailboxId);
    }
    if (action.dataset.action === "export") {
      const mailbox = state.mailboxes.find((item) => item.id === mailboxId);
      if (mailbox) {
        downloadJson(`${mailbox.address.replace(/[@.]/g, "_")}.json`, mailbox);
        setStatus(`已导出 ${mailbox.address}`, "ok");
      }
    }
    if (action.dataset.action === "remove") {
      removeMailbox(mailboxId);
    }
    return;
  }

  const target = event.target.closest("[data-mailbox-id]");
  if (!target) {
    return;
  }
  const mailbox = state.mailboxes.find((item) => item.id === target.dataset.mailboxId);
  if (!mailbox) {
    return;
  }
  state.activeMailboxId = mailbox.id;
  state.activeMessageId = mailbox.messages[0]?.id || null;
  saveWorkspace();
  render();
  if (state.activeMessageId) {
    loadMessageDetail(mailbox.id, state.activeMessageId, { silent: true });
  }
}

function handleMessageClick(event) {
  const target = event.target.closest("[data-message-id]");
  if (!target || !state.activeMailboxId) {
    return;
  }
  loadMessageDetail(state.activeMailboxId, target.dataset.messageId);
}

function bindEvents() {
  refs.fillRandomButton.addEventListener("click", () => {
    refs.addressPrefixInput.value = generateUsername();
    refs.passwordInput.value = generatePassword();
    setStatus("已自动生成账号前缀和密码", "ok");
  });
  refs.createMailboxForm.addEventListener("submit", createMailbox);
  refs.loginMailboxForm.addEventListener("submit", loginMailbox);
  refs.importJsonButton.addEventListener("click", () => refs.jsonFileInput.click());
  refs.jsonFileInput.addEventListener("change", (event) => importJson(event.target.files?.[0]));
  refs.exportWorkspaceButton.addEventListener("click", exportWorkspace);
  refs.exportMailboxButton.addEventListener("click", exportActiveMailbox);
  refs.refreshAllButton.addEventListener("click", refreshAllMailboxes);
  refs.refreshInboxButton.addEventListener("click", () => refreshActiveMailbox());
  refs.deleteMessageButton.addEventListener("click", deleteActiveMessage);
  refs.downloadRawButton.addEventListener("click", downloadActiveMessage);
  refs.refreshSmsConfigButton.addEventListener("click", fetchSmsConfig);
  refs.copyTencentWebhookButton.addEventListener("click", () =>
    copyText(refs.tencentWebhookUrl.textContent.trim(), "腾讯云地址"),
  );
  refs.copyAlibabaReportWebhookButton.addEventListener("click", () =>
    copyText(refs.alibabaReportWebhookUrl.textContent.trim(), "阿里云回执地址"),
  );
  refs.copyAlibabaInboundWebhookButton.addEventListener("click", () =>
    copyText(refs.alibabaInboundWebhookUrl.textContent.trim(), "阿里云上行地址"),
  );
  refs.copyGenericWebhookButton.addEventListener("click", () =>
    copyText(refs.genericWebhookUrl.textContent.trim(), "通用地址"),
  );
  refs.exportSmsButton.addEventListener("click", exportSmsWorkspace);
  refs.refreshSmsButton.addEventListener("click", () => fetchSmsInbox());
  refs.downloadSmsButton.addEventListener("click", downloadActiveSmsMessage);
  refs.deleteSmsButton.addEventListener("click", deleteActiveSmsMessage);
  refs.clearSmsButton.addEventListener("click", clearSmsMessages);
  refs.generatePersonaButton.addEventListener("click", () => addPersonas(1));
  refs.generatePersonaBatchButton.addEventListener("click", () => addPersonas(3));
  refs.exportPersonaButton.addEventListener("click", exportPersonas);
  refs.clearPersonaButton.addEventListener("click", clearPersonas);
  refs.mailboxList.addEventListener("click", handleMailboxClick);
  refs.messageList.addEventListener("click", handleMessageClick);
  refs.smsMessageList.addEventListener("click", handleSmsMessageClick);
  refs.personaList.addEventListener("click", handlePersonaClick);
  refs.readerContent.addEventListener("click", (event) => {
    const target = event.target.closest("[data-attachment-index]");
    if (target) {
      downloadAttachment(Number(target.dataset.attachmentIndex));
    }
  });
}

async function init() {
  loadWorkspace();
  loadPersonas();
  refs.passwordInput.value = generatePassword();
  bindEvents();
  render();
  renderSmsSection();
  renderPersonaSection();
  setSmsStatus("待连接", "warn");
  setPersonaStatus(personaState.profiles.length ? "已载入" : "待生成", personaState.profiles.length ? "ok" : "warn");
  await fetchDomains();
  await fetchSmsConfig();
  await fetchSmsInbox({ silent: true });
  await tryAutoImportLocalMailbox();
  if (getActiveMailbox()) {
    await refreshActiveMailbox({ silent: true });
  }
}

init().catch((error) => {
  console.error(error);
  setStatus(`初始化失败：${error.message}`, "error");
});
