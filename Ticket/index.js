require('dotenv').config();
const fs = require('fs');
const {
  Client, GatewayIntentBits, Partials, ChannelType, PermissionFlagsBits: P, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, SlashCommandBuilder, AttachmentBuilder,
  MessageFlags, Events,
} = require('discord.js');
const cfg = require('./config');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel],
});

const EPH = MessageFlags.Ephemeral;
const fill = (s, v = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const getCat = id => cfg.categories.find(c => c.id === id);

// ---- Zustand: steckt im Kanal-Topic "ticket:<owner>:<cat>:<claimer>", Zähler in data.json
const meta = ch => {
  const m = /^ticket:(\d+):(\w+):(\d*)/.exec(ch?.topic || '');
  return m && { owner: m[1], cat: m[2], claimer: m[3] || null };
};
const setMeta = (ch, m) => ch.setTopic(`ticket:${m.owner}:${m.cat}:${m.claimer || ''}`);
const nextNumber = () => {
  let d = { n: 0 };
  try { d = JSON.parse(fs.readFileSync('./data.json', 'utf8')); } catch {}
  d.n++;
  fs.writeFileSync('./data.json', JSON.stringify(d));
  return d.n;
};
const isStaff = (member, cat) =>
  member.permissions.has(P.Administrator) ||
  [...cfg.staffRoles, ...(cat?.staffRoles || [])].some(r => member.roles.cache.has(r));

// ---- UI-Bausteine
const btn = (id, b, disabled = false) => {
  const x = new ButtonBuilder().setCustomId(id).setLabel(b.label).setStyle(ButtonStyle[b.style] ?? ButtonStyle.Secondary).setDisabled(disabled);
  return b.emoji ? x.setEmoji(b.emoji) : x;
};
const ticketRow = claimed => new ActionRowBuilder().addComponents(
  btn('t_close', cfg.buttons.close),
  claimed ? btn('t_claim', cfg.buttons.claimed, true) : btn('t_claim', cfg.buttons.claim),
);
const logEmbed = (title, color, fields) =>
  new EmbedBuilder().setTitle(title).setColor(color).addFields(fields).setTimestamp();
const sendLog = payload => {
  if (!cfg.logChannelId) return;
  client.channels.fetch(cfg.logChannelId).then(c => c?.send(payload)).catch(() => {});
};

function panelMessage() {
  const p = cfg.panel;
  const e = new EmbedBuilder().setTitle(p.title).setDescription(p.description).setColor(p.color || cfg.colors.main);
  if (p.image) e.setImage(p.image);
  if (p.thumbnail) e.setThumbnail(p.thumbnail);
  if (p.footer) e.setFooter({ text: p.footer });

  if (p.style === 'select') {
    const menu = new StringSelectMenuBuilder().setCustomId('open_select').setPlaceholder(p.placeholder)
      .addOptions(cfg.categories.map(c => {
        const o = new StringSelectMenuOptionBuilder().setLabel(c.label).setValue(c.id);
        if (c.description) o.setDescription(c.description);
        if (c.emoji) o.setEmoji(c.emoji);
        return o;
      }));
    return { embeds: [e], components: [new ActionRowBuilder().addComponents(menu)] };
  }
  const buttons = cfg.categories.map(c => btn(`open:${c.id}`, c));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  return { embeds: [e], components: rows };
}

// ---- Ticket öffnen
async function startOpen(i, catId) {
  const cat = getCat(catId);
  if (!cat) return i.reply({ content: cfg.messages.error, flags: EPH });
  const open = i.guild.channels.cache.filter(c => meta(c)?.owner === i.user.id);
  if (open.size >= cfg.maxOpenPerUser) {
    return i.reply({ content: fill(cfg.messages.limit, { max: cfg.maxOpenPerUser, channel: open.first() }), flags: EPH });
  }
  if (cat.questions?.length) {
    const modal = new ModalBuilder().setCustomId(`modal:${cat.id}`).setTitle(cat.label.slice(0, 45));
    for (const q of cat.questions.slice(0, 5)) {
      const t = new TextInputBuilder().setCustomId(q.id).setLabel(q.label.slice(0, 45))
        .setStyle(q.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setRequired(q.required !== false).setMaxLength(q.max || 1000);
      if (q.placeholder) t.setPlaceholder(q.placeholder);
      modal.addComponents(new ActionRowBuilder().addComponents(t));
    }
    return i.showModal(modal);
  }
  return createTicket(i, cat, []);
}

async function createTicket(i, cat, answers) {
  await i.deferReply({ flags: EPH });
  const num = String(nextNumber()).padStart(4, '0');
  const staff = [...new Set([...cfg.staffRoles, ...(cat.staffRoles || [])])];
  const allow = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const ch = await i.guild.channels.create({
    name: fill(cfg.channelName, { prefix: cat.prefix || cat.id, number: num, user: i.user.username }),
    type: ChannelType.GuildText,
    parent: cat.parentId || cfg.parentId || null,
    topic: `ticket:${i.user.id}:${cat.id}:`,
    permissionOverwrites: [
      { id: i.guild.id, deny: [P.ViewChannel] },
      { id: i.user.id, allow },
      ...staff.map(id => ({ id, allow: [...allow, P.ManageMessages] })),
      { id: client.user.id, allow: [...allow, P.ManageChannels] },
    ],
  });

  const w = cat.welcome || {};
  const vars = { user: `<@${i.user.id}>`, ticket: num, category: cat.label, staff: staff.length ? staff.map(r => `<@&${r}>`).join(' ') : 'das Team' };
  const e = new EmbedBuilder().setTitle(fill(w.title, vars)).setDescription(fill(w.description, vars)).setColor(w.color || cfg.colors.main);
  for (const a of answers) e.addFields({ name: a.label, value: a.value.slice(0, 1024) || '—' });

  await ch.send({
    content: `<@${i.user.id}>${cat.pingStaff && staff.length ? ' ' + vars.staff : ''}`,
    embeds: [e],
    components: [ticketRow(false)],
  });
  await i.editReply(fill(cfg.messages.created, { channel: ch }));
  sendLog({ embeds: [logEmbed('🎫 Ticket geöffnet', cfg.colors.success, [
    { name: 'Ticket', value: `${ch} (${ch.name})`, inline: true },
    { name: 'User', value: `${i.user} (${i.user.tag})`, inline: true },
    { name: 'Kategorie', value: cat.label, inline: true },
  ])] });
}

// ---- Claim / Close
async function claim(i) {
  const m = meta(i.channel);
  if (!m) return i.reply({ content: cfg.messages.notTicket, flags: EPH });
  if (!isStaff(i.member, getCat(m.cat))) return i.reply({ content: cfg.messages.noPerm, flags: EPH });
  if (m.claimer) return i.reply({ content: fill(cfg.messages.alreadyClaimed, { staff: `<@${m.claimer}>` }), flags: EPH });
  await setMeta(i.channel, { ...m, claimer: i.user.id });
  await i.update({ components: [ticketRow(true)] });
  await i.channel.send({ embeds: [new EmbedBuilder().setColor(cfg.colors.success).setDescription(fill(cfg.messages.claimed, { staff: `${i.user}` }))] });
}

async function askClose(i) {
  const m = meta(i.channel);
  if (!m) return i.reply({ content: cfg.messages.notTicket, flags: EPH });
  const allowed = isStaff(i.member, getCat(m.cat)) || (cfg.ownerCanClose && m.owner === i.user.id);
  if (!allowed) return i.reply({ content: cfg.messages.noPerm, flags: EPH });
  if (!cfg.closeRequireReason) return closeTicket(i, 'Kein Grund angegeben');
  const modal = new ModalBuilder().setCustomId('t_closemodal').setTitle(cfg.messages.closeModalTitle)
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('reason').setLabel(cfg.messages.closeReasonLabel)
        .setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)));
  return i.showModal(modal);
}

async function transcript(ch) {
  const msgs = [];
  let before;
  while (msgs.length < 5000) {
    const batch = await ch.messages.fetch({ limit: 100, before });
    if (!batch.size) break;
    msgs.push(...batch.values());
    before = batch.last().id;
  }
  msgs.reverse();
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rows = msgs.map(m => {
    const extra = [
      ...m.embeds.map(e => `<div class="emb">${esc(e.title || '')} ${esc(e.description || '')}${e.fields.map(f => `<br><b>${esc(f.name)}</b>: ${esc(f.value)}`).join('')}</div>`),
      ...[...m.attachments.values()].map(a => `<div><a href="${esc(a.url)}">${esc(a.name)}</a></div>`),
    ].join('');
    return `<div class="m"><img src="${esc(m.author.displayAvatarURL({ size: 64 }))}"><div><b>${esc(m.author.tag)}</b> <span>${m.createdAt.toLocaleString('de-DE')}</span><div>${esc(m.content).replace(/\n/g, '<br>')}</div>${extra}</div></div>`;
  }).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>${esc(ch.name)}</title><style>
body{background:#313338;color:#dbdee1;font:14px sans-serif;padding:20px}.m{display:flex;gap:10px;margin:10px 0}
img{width:40px;height:40px;border-radius:50%}span{color:#949ba4;font-size:12px}.emb{border-left:4px solid #5865f2;background:#2b2d31;padding:6px 10px;margin-top:4px}a{color:#00a8fc}
</style><h2>#${esc(ch.name)}</h2>${rows}`;
  return new AttachmentBuilder(Buffer.from(html), { name: `${ch.name}.html` });
}

async function closeTicket(i, reason) {
  const ch = i.channel;
  const m = meta(ch);
  if (!m) return i.reply({ content: cfg.messages.notTicket, flags: EPH });
  const cat = getCat(m.cat);
  await i.deferReply();
  reason = reason || 'Kein Grund angegeben';
  await i.editReply({ embeds: [new EmbedBuilder().setColor(cfg.colors.danger).setDescription(
    fill(cfg.messages.closing, { closer: `${i.user}`, reason, sec: cfg.deleteDelaySec }))] });

  const file = cfg.transcript ? await transcript(ch).catch(() => null) : null;
  const files = file ? [file] : [];
  sendLog({
    embeds: [logEmbed('🔒 Ticket geschlossen', cfg.colors.danger, [
      { name: 'Ticket', value: ch.name, inline: true },
      { name: 'Besitzer', value: `<@${m.owner}>`, inline: true },
      { name: 'Geschlossen von', value: `${i.user}`, inline: true },
      { name: 'Übernommen von', value: m.claimer ? `<@${m.claimer}>` : '—', inline: true },
      { name: 'Kategorie', value: cat?.label || m.cat, inline: true },
      { name: 'Grund', value: reason.slice(0, 1024) },
    ])],
    files,
  });

  const owner = await client.users.fetch(m.owner).catch(() => null);
  if (owner) {
    if (cfg.dmTranscript && file) await owner.send({ content: `📄 Transcript von **${ch.name}**`, files }).catch(() => {});
    if (cfg.rating) {
      const row = new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map(n =>
        new ButtonBuilder().setCustomId(`rate:${ch.name}:${m.claimer || 0}:${n}`).setLabel('⭐'.repeat(n)).setStyle(ButtonStyle.Secondary)));
      await owner.send({
        embeds: [new EmbedBuilder().setColor(cfg.colors.warn).setTitle(cfg.messages.ratingTitle).setDescription(fill(cfg.messages.ratingText, { ticket: ch.name }))],
        components: [row],
      }).catch(() => {});
    }
  }
  setTimeout(() => ch.delete().catch(() => {}), cfg.deleteDelaySec * 1000);
}

async function rate(i) {
  const [, name, claimer, n] = i.customId.split(':');
  await i.update({ embeds: [new EmbedBuilder().setColor(cfg.colors.success).setDescription(cfg.messages.ratingThanks)], components: [] });
  sendLog({ embeds: [logEmbed('⭐ Bewertung', cfg.colors.warn, [
    { name: 'Ticket', value: name, inline: true },
    { name: 'Sterne', value: '⭐'.repeat(+n), inline: true },
    { name: 'User', value: `${i.user.tag}`, inline: true },
    { name: 'Bearbeiter', value: claimer !== '0' ? `<@${claimer}>` : '—', inline: true },
  ])] });
}

// ---- Slash-Commands
const commands = [
  new SlashCommandBuilder().setName('panel').setDescription('Sendet das Ticket-Panel')
    .setDefaultMemberPermissions(P.Administrator)
    .addChannelOption(o => o.setName('kanal').setDescription('Ziel-Kanal (Standard: hier)').addChannelTypes(ChannelType.GuildText)),
  new SlashCommandBuilder().setName('say').setDescription('Bot sendet eine Nachricht')
    .addStringOption(o => o.setName('text').setDescription('Was soll gesagt werden').setRequired(true)),
  new SlashCommandBuilder().setName('ticket').setDescription('Ticket verwalten').setDMPermission(false)
    .addSubcommand(s => s.setName('add').setDescription('User hinzufügen').addUserOption(o => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('User entfernen').addUserOption(o => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand(s => s.setName('rename').setDescription('Ticket umbenennen').addStringOption(o => o.setName('name').setDescription('Neuer Name').setRequired(true)))
    .addSubcommand(s => s.setName('close').setDescription('Ticket schließen').addStringOption(o => o.setName('grund').setDescription('Grund'))),
].map(c => c.toJSON());

const sayCache = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sayCache) if (now - v.ts > 5 * 60 * 1000) sayCache.delete(k);
}, 60 * 1000).unref?.();

async function handleCommand(i) {
  if (i.commandName === 'panel') {
    const target = i.options.getChannel('kanal') || i.channel;
    await target.send(panelMessage());
    return i.reply({ content: `✅ Panel gesendet in ${target}`, flags: EPH });
  }
  if (i.commandName === 'say') {
    const text = i.options.getString('text');
    const key = i.id;
    sayCache.set(key, { text, channelId: i.channelId, ts: Date.now() });
    const menu = new StringSelectMenuBuilder().setCustomId(`say:${key}`).setPlaceholder('Wie oft soll der Bot das senden?')
      .addOptions([1, 2, 3, 5, 10, 25, 50].map(n =>
        new StringSelectMenuOptionBuilder().setLabel(`${n}x senden`).setValue(String(n))));
    return i.reply({
      content: `**Vorschau:**\n>>> ${text}`,
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: EPH,
    });
  }
  const m = meta(i.channel);
  if (!m) return i.reply({ content: cfg.messages.notTicket, flags: EPH });
  const sub = i.options.getSubcommand();
  if (sub === 'close') {
    const allowed = isStaff(i.member, getCat(m.cat)) || (cfg.ownerCanClose && m.owner === i.user.id);
    if (!allowed) return i.reply({ content: cfg.messages.noPerm, flags: EPH });
    return closeTicket(i, i.options.getString('grund'));
  }
  if (!isStaff(i.member, getCat(m.cat))) return i.reply({ content: cfg.messages.noPerm, flags: EPH });
  if (sub === 'add') {
    const u = i.options.getUser('user');
    await i.channel.permissionOverwrites.edit(u, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
    return i.reply({ content: `✅ ${u} hinzugefügt.` });
  }
  if (sub === 'remove') {
    const u = i.options.getUser('user');
    await i.channel.permissionOverwrites.delete(u);
    return i.reply({ content: `✅ ${u} entfernt.` });
  }
  if (sub === 'rename') {
    await i.channel.setName(i.options.getString('name'));
    return i.reply({ content: '✅ Umbenannt.', flags: EPH });
  }
}

// ---- Router
client.once(Events.ClientReady, async () => {
  const target = cfg.guildId ? await client.guilds.fetch(cfg.guildId).catch(() => null) : null;
  await (target ? target.commands.set(commands) : client.application.commands.set(commands));
  console.log(`Online als ${client.user.tag}`);
});

client.on(Events.InteractionCreate, async i => {
  try {
    if (i.isChatInputCommand()) return await handleCommand(i);
    if (i.isButton()) {
      const id = i.customId;
      if (id.startsWith('open:')) return await startOpen(i, id.slice(5));
      if (id === 't_close') return await askClose(i);
      if (id === 't_claim') return await claim(i);
      if (id.startsWith('rate:')) return await rate(i);
    }
    if (i.isStringSelectMenu() && i.customId === 'open_select') {
      await startOpen(i, i.values[0]);
      return i.message.edit(panelMessage()).catch(() => {}); // Auswahl zurücksetzen
    }
    if (i.isStringSelectMenu() && i.customId.startsWith('say:')) {
      const key = i.customId.slice(4);
      const data = sayCache.get(key);
      if (!data) return i.update({ content: '⚠️ Abgelaufen. Nochmal `/say` benutzen.', components: [] });
      sayCache.delete(key);
      const count = Math.min(parseInt(i.values[0], 10) || 1, 50);
      const ch = await client.channels.fetch(data.channelId).catch(() => null);
      if (!ch) return i.update({ content: '⚠️ Kanal nicht gefunden.', components: [] });
      await i.update({ content: `⏳ Sende ${count}x...`, components: [] });
      let ok = 0;
      for (let n = 0; n < count; n++) {
        try { await ch.send(data.text); ok++; } catch {}
      }
      return i.editReply({ content: `✅ ${ok}/${count} gesendet.`, components: [] });
    }
    if (i.isModalSubmit()) {
      if (i.customId.startsWith('modal:')) {
        const cat = getCat(i.customId.slice(6));
        const answers = cat.questions.slice(0, 5).map(q => ({ label: q.label, value: i.fields.getTextInputValue(q.id) }));
        return await createTicket(i, cat, answers);
      }
      if (i.customId === 't_closemodal') return await closeTicket(i, i.fields.getTextInputValue('reason'));
    }
  } catch (err) {
    console.error(err);
    const p = { content: cfg.messages.error, flags: EPH };
    (i.deferred || i.replied ? i.followUp(p) : i.reply(p)).catch(() => {});
  }
});

client.login(process.env.TOKEN);
