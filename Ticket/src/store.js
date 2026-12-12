const fs = require('node:fs');
const path = require('node:path');

const env = process.env;

// Alles, was eine Team-Rolle einzeln dürfen kann.
const PERM_KEYS = ['view', 'claim', 'close', 'priority', 'rename', 'users', 'bl_add', 'bl_remove', 'bl_list'];
// Auf Railway zeigt DATA_FILE auf das Volume, sonst gehen die Einstellungen bei jedem Deploy verloren.
const FILE = env.DATA_FILE || path.join(__dirname, '..', 'data.json');
fs.mkdirSync(path.dirname(FILE), { recursive: true });

function readAll() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

// Werte aus data.json gewinnen, .env ist nur der Fallback
function getCfg(guildId) {
  const saved = readAll()[guildId] ?? {};
  // Alte Einstellung mit nur einer Support-Rolle: die bekommt alle Rechte.
  const legacy = saved.supportRoleId || env.SUPPORT_ROLE_ID;
  return {
    roles: saved.roles ?? (legacy ? { [legacy]: PERM_KEYS.slice(0, 6) } : {}),
    supportRoleId: saved.supportRoleId || env.SUPPORT_ROLE_ID || null,
    adminRoleId: saved.adminRoleId || null,
    categories: saved.categories ?? {},
    categoryId: saved.categoryId || env.TICKET_CATEGORY_ID || null,
    logId: saved.logId || env.LOG_CHANNEL_ID || null,
    blacklist: saved.blacklist ?? [],
    remindHours: saved.remindHours ?? 48,
    closeHours: saved.closeHours ?? 72,
    welcomeChannelId: saved.welcomeChannelId ?? null,
    welcomeRoleId: saved.welcomeRoleId ?? null,
  };
}

function saveCfg(guildId, values) {
  const all = readAll();
  all[guildId] = { ...all[guildId], ...values };
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
}

module.exports = { getCfg, saveCfg, PERM_KEYS };
