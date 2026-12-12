require('dotenv').config();
const path = require('node:path');
const {
  Client, GatewayIntentBits, Events, MessageFlags,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder,
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder,
  ChannelType, PermissionFlagsBits: P,
  SlashCommandBuilder, REST, Routes, ApplicationFlags,
  ApplicationIntegrationType, InteractionContextType,
} = require('discord.js');
const { TYPES } = require('./config');
const { getCfg, saveCfg, PERM_KEYS } = require('./store');
const { welcomeCommand, onWelcomeCommand, onMemberJoin } = require('./welcome');
const { rulesCommand, onRulesCommand } = require('./rules');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('DISCORD_TOKEN und CLIENT_ID fehlen in der .env');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const EPHEMERAL = MessageFlags.Ephemeral;
let membersIntent = false;

const commands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Support panel')
    .setDefaultMemberPermissions(P.Administrator)
    .addSubcommand((c) => c.setName('send').setDescription('Post the panel in this channel')),
  new SlashCommandBuilder()
    .setName('setpermissions')
    .setDescription('Choose what a role may do with tickets')
    .setDefaultMemberPermissions(P.Administrator)
    .addRoleOption((o) => o.setName('role').setDescription('Team role').setRequired(true)),
  new SlashCommandBuilder()
    .setName('permissionsview')
    .setDescription('Show roles with ticket permissions and edit them')
    .setDefaultMemberPermissions(P.Administrator),
  new SlashCommandBuilder()
    .setName('setremindtime')
    .setDescription('Hours of silence before the reminder (default 48)')
    .setDefaultMemberPermissions(P.Administrator)
    .addIntegerOption((o) => o.setName('hours').setDescription('Hours').setRequired(true).setMinValue(1).setMaxValue(720)),
  new SlashCommandBuilder()
    .setName('setclosetime')
    .setDescription('Hours of silence before a ticket closes (default 72)')
    .setDefaultMemberPermissions(P.Administrator)
    .addIntegerOption((o) => o.setName('hours').setDescription('Hours').setRequired(true).setMinValue(1).setMaxValue(720)),
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Create the ticket categories and log channel')
    .setDefaultMemberPermissions(P.Administrator),
  new SlashCommandBuilder()
    .setName('add')
    .setDescription('Add someone to this ticket')
    .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)),
  new SlashCommandBuilder()
    .setName('remove')
    .setDescription('Remove someone from this ticket')
    .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)),
  new SlashCommandBuilder()
    .setName('priority')
    .setDescription('Set the priority of this ticket')
    .addStringOption((o) => o.setName('level').setDescription('Priority').setRequired(true)
      .addChoices({ name: 'High', value: 'high' }, { name: 'Medium', value: 'medium' }, { name: 'Low', value: 'low' })),
  new SlashCommandBuilder()
    .setName('rename')
    .setDescription('Rename this ticket channel')
    .addStringOption((o) => o.setName('name').setDescription('New name').setRequired(true).setMaxLength(60)),
  new SlashCommandBuilder()
    .setName('blacklist')
    .setDescription('Block people from opening tickets')
    .addSubcommand((c) => c.setName('add').setDescription('Block a user')
      .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand((c) => c.setName('remove').setDescription('Unblock a user')
      .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand((c) => c.setName('list').setDescription('Show blocked users')),
  new SlashCommandBuilder()
    .setName('say')
    .setDescription('Bot sendet eine Nachricht in diesem Kanal')
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
    .addStringOption((o) => o.setName('text').setDescription('Was soll gesagt werden').setRequired(true))
    .addRoleOption((o) => o.setName('rolle').setDescription('Optional: Rolle pingen'))
    .addRoleOption((o) => o.setName('rolle2').setDescription('Optional: zweite Rolle'))
    .addRoleOption((o) => o.setName('rolle3').setDescription('Optional: dritte Rolle'))
    .addRoleOption((o) => o.setName('rolle4').setDescription('Optional: vierte Rolle'))
    .addRoleOption((o) => o.setName('rolle5').setDescription('Optional: fünfte Rolle'))
    .addUserOption((o) => o.setName('user').setDescription('Optional: User pingen'))
    .addUserOption((o) => o.setName('user2').setDescription('Optional: zweiter User'))
    .addUserOption((o) => o.setName('user3').setDescription('Optional: dritter User')),
  new SlashCommandBuilder()
    .setName('sayping')
    .setDescription('Nachricht mit ~40 zufälligen Member-Pings (Bot muss im Server sein)')
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('text').setDescription('Was soll gesagt werden').setRequired(true))
    .addIntegerOption((o) => o.setName('anzahl').setDescription('Wie viele Pings (1-40, default 40)').setMinValue(1).setMaxValue(40)),
  welcomeCommand,
  rulesCommand,
].map((c) => c.toJSON());

// Standard-Emojis. Beim Start werden sie durch die eigenen aus assets/emojis ersetzt.
const ICONS = { open: '🟢', claimed: '🙋', high: '🔴', medium: '🟠', low: '🟢', close: '🔒', claim: '✅', clock: '⏰' };
const ICON_FILES = {
  open: 'st_open', claimed: 'st_claimed', high: 'prio_high', medium: 'prio_medium', low: 'prio_low',
  close: 'btn_close', claim: 'btn_claim', clock: 'st_clock',
};

// slug ist das Emoji am Kanalnamen, dort gehen keine eigenen Emojis.
const PRIORITY = {
  high: { get label() { return `${ICONS.high} Hoch`; }, slug: '🔴', rank: 0, color: 0xed4245 },
  medium: { get label() { return `${ICONS.medium} Mittel`; }, slug: '🟠', rank: 1, color: 0xf0a020 },
  low: { get label() { return `${ICONS.low} Niedrig`; }, slug: '🟢', rank: 3, color: 0x3ba55d },
};

// Nimmt "-hoch", "-mittel" oder "-niedrig" vom Ende des Kanalnamens.
const stripPriority = (name) => name.replace(/-(🔴|🟠|🟢|hoch|mittel|niedrig)$/u, '').slice(0, 85);

// Tickets ohne Priorität liegen zwischen Mittel und Niedrig.
const rankOf = (name) => Object.values(PRIORITY).find((p) => name.endsWith(p.slug))?.rank ?? 2;

// Sortiert die Tickets in der Kategorie: hohe Priorität oben, bei gleicher Stufe das ältere zuerst.
async function sortTickets(channel, newName) {
  if (!channel.parent) return;
  const rank = (c) => rankOf(c.id === channel.id ? newName : c.name);
  const tickets = [...channel.parent.children.cache.filter((c) => parseTopic(c)).values()]
    .sort((a, b) => rank(a) - rank(b) || a.createdTimestamp - b.createdTimestamp);
  await channel.guild.channels.setPositions(tickets.map((c, i) => ({ channel: c.id, position: i })));
}

const priorityOf = (name) => Object.values(PRIORITY).find((p) => name.endsWith(p.slug)) ?? null;

// Die erste Nachricht im Ticket ist die große Nachricht vom Bot.
async function findTicketMessage(channel) {
  const first = (await channel.messages.fetch({ after: '0', limit: 1 })).first();
  return first?.author.id === client.user.id && first.flags.has(MessageFlags.IsComponentsV2) ? first : null;
}

const HOUR = 60 * 60 * 1000;

const PERM_LABELS = {
  view: ['Tickets sehen', 'Alle Tickets lesen und darin schreiben'],
  claim: ['Tickets übernehmen', 'Button "Übernehmen"'],
  close: ['Tickets schließen', 'Auch fremde Tickets schließen'],
  priority: ['Priorität setzen', '/priority'],
  rename: ['Tickets umbenennen', '/rename'],
  users: ['Leute hinzufügen/entfernen', '/add und /remove'],
  bl_add: ['Blacklist: hinzufügen', '/blacklist add'],
  bl_remove: ['Blacklist: entfernen', '/blacklist remove'],
  bl_list: ['Blacklist: anzeigen', '/blacklist list'],
};

// Rollen, die Tickets sehen dürfen
const staffRoles = (guildId) =>
  Object.entries(getCfg(guildId).roles).filter(([, perms]) => perms.includes('view')).map(([id]) => id);

// Admins dürfen alles, alle anderen nur, was eine ihrer Rollen erlaubt.
const can = (member, perm) => {
  if (member.permissions.has(P.Administrator)) return true;
  const { roles } = getCfg(member.guild.id);
  return Object.entries(roles).some(([id, perms]) => member.roles.cache.has(id) && perms.includes(perm));
};

// Wer das Ticket hat, wer es übernommen hat und welcher Typ es ist, steht im Kanalthema.
const parseTopic = (channel) => {
  if (!channel?.topic?.startsWith('ticket|')) return null;
  const [, owner, type, claimed] = channel.topic.split('|');
  return { owner, type, claimed: claimed || null };
};
const makeTopic = (owner, type, claimed = '') => `ticket|${owner}|${type}|${claimed}`;

const statusText = (claimedBy) =>
  (claimedBy ? `${ICONS.claimed} Übernommen von <@${claimedBy}>` : `${ICONS.open} Offen`);

function panelMessage() {
  const banner = new AttachmentBuilder(path.join(__dirname, '..', 'assets', 'banner.png'), { name: 'banner.png' });

  const top = new ContainerBuilder().addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://banner.png')),
  );

  const list = Object.values(TYPES).map((t) => `${t.emoji} **${t.label}** – ${t.desc}`).join('\n');
  const buttons = new ActionRowBuilder().addComponents(
    Object.entries(TYPES).map(([key, t]) =>
      new ButtonBuilder().setCustomId(`ticket:open:${key}`).setLabel(t.label).setStyle(t.style)),
  );

  const bottom = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## Herzlich Willkommen im Support!\nWenn du Hilfe benötigst / ein Anliegen hast, kannst du hier ein Ticket erstellen.\n\n${list}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
    .addActionRowComponents(buttons);

  return { flags: MessageFlags.IsComponentsV2, components: [top, bottom], files: [banner] };
}

// Baut die Ticket-Nachricht aus dem aktuellen Stand neu auf (Banner, Text, Buttons).
function buildTicket({ typeKey, ownerId, ownerName, claimedBy, priority }) {
  const type = TYPES[typeKey];
  const file = `${typeKey}.png`;
  const banner = new AttachmentBuilder(path.join(__dirname, '..', 'assets', 'tickets', file), { name: file });

  const top = new ContainerBuilder().addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${file}`)),
  );

  const lines = [
    `## ${type.emoji} ${type.label}`,
    `Hey <@${ownerId}>, schreib kurz was du brauchst. Jemand vom Team meldet sich gleich.`,
    '',
    `**Erstellt von** ・ ${ownerName}`,
    `**Status** ・ ${statusText(claimedBy)}`,
  ];
  if (priority) lines.push(`**Priorität** ・ ${priority.label}`);

  const bottom = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
    .addActionRowComponents(ticketButtons(Boolean(claimedBy)));
  if (priority) bottom.setAccentColor(priority.color);

  return { flags: MessageFlags.IsComponentsV2, components: [top, bottom], files: [banner] };
}

async function renderTicket(channel, info, { claimedBy = info.claimed, name = channel.name } = {}) {
  const owner = await client.users.fetch(info.owner).catch(() => null);
  return buildTicket({
    typeKey: info.type,
    ownerId: info.owner,
    ownerName: owner?.displayName ?? 'Unbekannt',
    claimedBy,
    priority: priorityOf(name),
  });
}

function ticketButtons(claimed = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:close').setLabel('Schließen').setEmoji(ICONS.close).setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('ticket:claim')
      .setEmoji(ICONS.claim)
      .setLabel(claimed ? 'Übernommen' : 'Übernehmen')
      .setStyle(claimed ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setDisabled(claimed),
  );
}

const sayCache = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sayCache) if (now - v.ts > 14 * 60 * 1000) sayCache.delete(k);
}, 60 * 1000).unref?.();

const opening = new Set();

// Jeder Tickettyp hat eine eigene Kategorie. Alte Server mit nur einer Kategorie laufen weiter.
function categoryFor(guild, typeKey) {
  const cfg = getCfg(guild.id);
  const own = guild.channels.cache.get(cfg.categories[typeKey]);
  return own?.id ?? cfg.categoryId;
}

async function openTicket(interaction, typeKey, answers = []) {
  if (opening.has(interaction.user.id)) return interaction.editReply('Dein Ticket wird gerade erstellt.');
  opening.add(interaction.user.id);
  try {
    return await createTicket(interaction, typeKey, answers);
  } finally {
    opening.delete(interaction.user.id);
  }
}

async function createTicket(interaction, typeKey, answers) {
  const { guild, user } = interaction;
  const type = TYPES[typeKey];

  if (getCfg(guild.id).blacklist.includes(user.id)) {
    return interaction.editReply('Du bist für Tickets gesperrt.');
  }

  const open = guild.channels.cache.find((c) => parseTopic(c)?.owner === user.id);
  if (open) return interaction.editReply(`Du hast schon ein Ticket: ${open}`);

  const roles = staffRoles(guild.id);
  const access = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];

  const channel = await guild.channels.create({
    name: `${typeKey}-${user.username}`.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 90),
    type: ChannelType.GuildText,
    parent: categoryFor(guild, typeKey),
    topic: makeTopic(user.id, typeKey),
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
      { id: user.id, allow: access },
      ...roles.map((id) => ({ id, allow: access })),
      { id: client.user.id, allow: [...access, P.ManageChannels] },
    ],
  });

  await channel.send({
    ...buildTicket({ typeKey, ownerId: user.id, ownerName: user.displayName, claimedBy: null, priority: null }),
    allowedMentions: { users: [user.id] },
  });

  if (answers.length) {
    const details = new EmbedBuilder()
      .setColor(0x2b2d31)
      .setTitle('Angaben')
      .addFields(answers.map((a) => ({ name: a.label, value: a.value.slice(0, 1024) })));
    await channel.send({ embeds: [details] });
  }

  return interaction.editReply(`Dein Ticket: ${channel}`);
}

async function transcript(channel) {
  const messages = [];
  let before;
  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last().id;
  }

  const lines = messages.reverse().map((m) => {
    const time = m.createdAt.toISOString().replace('T', ' ').slice(0, 19);
    const parts = [
      m.content,
      ...m.embeds.map((e) => `[Embed] ${e.title ?? ''} ${e.description ?? ''}`.trim()),
      ...m.attachments.map((a) => `[Datei] ${a.url}`),
    ].filter(Boolean);
    return `[${time}] ${m.author.tag}: ${parts.join('\n    ')}`;
  });
  return Buffer.from(lines.join('\n') || '(leer)', 'utf8');
}

const closing = new Set();

async function finishTicket(channel, info, closedBy) {
  if (closing.has(channel.id)) return;
  closing.add(channel.id);
  const logId = getCfg(channel.guild.id).logId;
  if (logId) {
    try {
      const log = await client.channels.fetch(logId);
      const embed = new EmbedBuilder()
        .setColor(0x4e5058)
        .setTitle('Ticket geschlossen')
        .addFields(
          { name: 'Ticket', value: channel.name, inline: true },
          { name: 'Typ', value: TYPES[info.type]?.label ?? info.type, inline: true },
          { name: 'Ersteller', value: `<@${info.owner}>`, inline: true },
          { name: 'Übernommen von', value: info.claimed ? `<@${info.claimed}>` : '–', inline: true },
          { name: 'Geschlossen von', value: closedBy, inline: true },
        )
        .setTimestamp();
      const file = new AttachmentBuilder(await transcript(channel), { name: `${channel.name}.txt` });
      await log.send({ embeds: [embed], files: [file] });
    } catch (err) {
      console.error('Log konnte nicht gesendet werden:', err.message);
    }
  }

  setTimeout(() => channel.delete().catch(console.error), 5000);
}

// Die Emoji-Bilder aus assets/emojis werden einmalig als App-Emojis hochgeladen.
async function loadEmojis() {
  try {
    const existing = await client.application.emojis.fetch();
    const wanted = [
      ...Object.values(TYPES).map((t) => [t.emojiName, (e) => { t.emoji = e; }]),
      ...Object.entries(ICON_FILES).map(([key, name]) => [name, (e) => { ICONS[key] = e; }]),
    ];
    for (const [name, apply] of wanted) {
      let emoji = existing.find((e) => e.name === name);
      if (!emoji) {
        const file = path.join(__dirname, '..', 'assets', 'emojis', `${name}.png`);
        emoji = await client.application.emojis.create({ attachment: file, name });
      }
      apply(emoji.toString());
    }
  } catch (err) {
    console.error('Emojis nicht geladen, nehme die Standard-Emojis:', err.message);
  }
}

client.once(Events.ClientReady, async (c) => {
  await loadEmojis();
  const rest = new REST().setToken(DISCORD_TOKEN);
  const globalCmds = commands.filter((cmd) => cmd.name === 'say' || cmd.name === 'sayping');
  const guildCmds = commands.filter((cmd) => cmd.name !== 'say' && cmd.name !== 'sayping');
  if (GUILD_ID) {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: guildCmds });
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: globalCmds });
  } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  }
  console.log(`Eingeloggt als ${c.user.tag}`);

  setTimeout(checkInactive, 30 * 1000);
  setInterval(checkInactive, 10 * 60 * 1000);
});

// Nach einiger Stille im Ticket gibt es eine Erinnerung, danach wird es geschlossen (Standard 48 und 72 Stunden).
async function checkTicket(channel, info) {
  const recent = await channel.messages.fetch({ limit: 50 });
  const humans = recent.filter((m) => !m.author.bot);
  const lastActive = humans.size ? Math.max(...humans.map((m) => m.createdTimestamp)) : channel.createdTimestamp;
  const idle = Date.now() - lastActive;
  const { remindHours, closeHours } = getCfg(channel.guild.id);

  if (idle >= closeHours * HOUR) {
    await channel.send(`${ICONS.clock} Seit ${closeHours} Stunden hat hier niemand geschrieben, das Ticket wird geschlossen.`);
    return finishTicket(channel, info, 'Automatisch (inaktiv)');
  }

  if (idle >= remindHours * HOUR) {
    const reminded = recent.some((m) =>
      m.author.bot && m.content.startsWith(ICONS.clock) && m.createdTimestamp > lastActive);
    if (reminded) return;
    await channel.send({
      content: `${ICONS.clock} <@${info.owner}>, hier hat sich seit ${remindHours} Stunden nichts getan. Wenn in den nächsten ${closeHours - remindHours} Stunden nichts kommt, wird das Ticket geschlossen.`,
      allowedMentions: { users: [info.owner] },
    });
  }
}

let checking = false;
async function checkInactive() {
  if (checking) return;
  checking = true;
  try {
    for (const guild of client.guilds.cache.values()) {
      for (const channel of guild.channels.cache.values()) {
        const info = parseTopic(channel);
        if (!info || !channel.isTextBased()) continue;
        await checkTicket(channel, info).catch((err) => console.error(`Prüfung ${channel.name}:`, err.message));
      }
    }
  } finally {
    checking = false;
  }
}

// Neue Team-Rollen gelten sofort auch für schon offene Tickets und den Log-Kanal.
async function syncRoles(guild, before, after) {
  const gone = before.filter((id) => !after.includes(id));
  const logs = guild.channels.cache.get(getCfg(guild.id).logId);

  for (const channel of guild.channels.cache.values()) {
    const isCategory = Object.values(getCfg(guild.id).categories).includes(channel.id);
    if (!parseTopic(channel) && channel.id !== logs?.id && !isCategory) continue;
    for (const id of gone) await channel.permissionOverwrites.delete(id).catch(() => {});
    for (const id of after) {
      await channel.permissionOverwrites
        .edit(id, { ViewChannel: true, ReadMessageHistory: true, SendMessages: channel.id !== logs?.id && !isCategory })
        .catch(() => {});
    }
  }
}

async function onCommand(interaction) {
  const { commandName, guild } = interaction;

  // Discord lässt sich pro Server umstellen, deshalb prüfen wir die Admin-Befehle zusätzlich selbst.
  const adminOnly = ['setup', 'panel', 'setpermissions', 'permissionsview', 'setremindtime', 'setclosetime', 'welcome', 'sendrules'].includes(commandName);
  const perm = commandName === 'blacklist' ? `bl_${interaction.options.getSubcommand()}` : null;
  if (adminOnly && !interaction.memberPermissions?.has(P.Administrator)) {
    return interaction.reply({ content: 'Das geht nur mit Admin-Rechten.', flags: EPHEMERAL });
  }
  if (perm && !can(interaction.member, perm)) {
    return interaction.reply({ content: 'Dafür hast du keine Rechte.', flags: EPHEMERAL });
  }

  if (commandName === 'welcome') return onWelcomeCommand(interaction, { membersIntent });
  if (commandName === 'sendrules') return onRulesCommand(interaction);

  if (commandName === 'sayping') {
    if (!interaction.guild) {
      return interaction.reply({ content: 'Nur in einem Server nutzbar.', flags: EPHEMERAL });
    }
    const text = interaction.options.getString('text');
    const anzahl = interaction.options.getInteger('anzahl') ?? 40;
    const key = interaction.id;
    sayCache.set(key, { text, anzahl, guildId: interaction.guildId, ts: Date.now(), kind: 'ping' });
    const button = new ButtonBuilder()
      .setCustomId(`sayping:${key}`)
      .setLabel(`${anzahl} pingen`)
      .setStyle(ButtonStyle.Danger);
    return interaction.reply({
      content: `**Vorschau:**\n>>> ${text}\n\nPings pro click: ${anzahl}`,
      components: [new ActionRowBuilder().addComponents(button)],
      flags: EPHEMERAL,
      allowedMentions: { parse: [] },
    });
  }

  if (commandName === 'say') {
    let text = interaction.options.getString('text');
    const roles = ['rolle', 'rolle2', 'rolle3', 'rolle4', 'rolle5']
      .map((n) => interaction.options.getRole(n)).filter(Boolean);
    const users = ['user', 'user2', 'user3']
      .map((n) => interaction.options.getUser(n)).filter(Boolean);
    const extras = [
      ...roles.map((r) => `<@&${r.id}>`),
      ...users.map((u) => `<@${u.id}>`),
    ];
    if (extras.length) text = `${extras.join(' ')} ${text}`;
    const key = interaction.id;
    sayCache.set(key, { text, ts: Date.now() });
    const button = new ButtonBuilder()
      .setCustomId(`say:${key}`)
      .setLabel('5x senden')
      .setStyle(ButtonStyle.Primary);
    return interaction.reply({
      content: `**Vorschau:**\n>>> ${text}`,
      components: [new ActionRowBuilder().addComponents(button)],
      flags: EPHEMERAL,
      allowedMentions: { parse: [] },
    });
  }

  if (commandName === 'setup') {
    await interaction.deferReply({ flags: EPHEMERAL });
    const cfg = getCfg(guild.id);

    // Die Kategorien sind für alle versteckt. Wer ein Ticket darin hat, sieht sie automatisch.
    const names = { support: 'Allgemein', report: 'Nutzermeldungen', application: 'Bewerbungen' };
    const categories = { ...cfg.categories };
    for (const key of Object.keys(TYPES)) {
      if (guild.channels.cache.has(categories[key])) continue;
      const made = await guild.channels.create({
        name: names[key] ?? TYPES[key].label,
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
          ...staffRoles(guild.id).map((id) => ({ id, allow: [P.ViewChannel, P.ReadMessageHistory] })),
          { id: client.user.id, allow: [P.ViewChannel, P.ManageChannels, P.SendMessages] },
        ],
      });
      categories[key] = made.id;
    }

    const log = guild.channels.cache.get(cfg.logId) ?? await guild.channels.create({
      name: 'ticket-logs',
      type: ChannelType.GuildText,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
        ...staffRoles(guild.id).map((id) => ({ id, allow: [P.ViewChannel, P.ReadMessageHistory] })),
        { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.AttachFiles, P.EmbedLinks] },
      ],
    });

    saveCfg(guild.id, { categories, logId: log.id });
    return interaction.editReply(`Die drei Kategorien und${log} sind da. Das Team stellst du mit \`/setpermissions\` ein.`);
  }

  if (commandName === 'panel') {
    await interaction.channel.send(panelMessage());
    return interaction.reply({ content: 'Das Panel ist gepostet.', flags: EPHEMERAL });
  }

  if (commandName === 'setremindtime' || commandName === 'setclosetime') {
    const hours = interaction.options.getInteger('hours');
    const cfg = getCfg(guild.id);
    const isRemind = commandName === 'setremindtime';
    const remind = isRemind ? hours : cfg.remindHours;
    const close = isRemind ? cfg.closeHours : hours;
    if (remind >= close) {
      return interaction.reply({
        content: `Die Erinnerung muss vor dem Schließen kommen. Gerade: Erinnerung nach ${cfg.remindHours} h, Schließen nach ${cfg.closeHours} h.`,
        flags: EPHEMERAL,
      });
    }
    saveCfg(guild.id, isRemind ? { remindHours: hours } : { closeHours: hours });
    return interaction.reply({
      content: `Erinnerung nach ${remind} Stunden, Schließen nach ${close} Stunden Stille.`,
      flags: EPHEMERAL,
    });
  }

  if (commandName === 'setpermissions') {
    const role = interaction.options.getRole('role');
    if (role.id === guild.id) {
      return interaction.reply({ content: 'Nimm eine echte Rolle, @everyone geht hier nicht.', flags: EPHEMERAL });
    }
    return interaction.reply({ ...permsPrompt(role), flags: EPHEMERAL, allowedMentions: { parse: [] } });
  }

  if (commandName === 'permissionsview') {
    const { roles } = getCfg(guild.id);
    const entries = Object.entries(roles).filter(([id]) => guild.roles.cache.has(id));
    if (!entries.length) {
      return interaction.reply({ content: 'Bisher hat keine Rolle Rechte. Stell sie mit `/setpermissions` ein.', flags: EPHEMERAL });
    }
    const text = entries.map(([id, perms]) => `<@&${id}>: ${perms.map((v) => PERM_LABELS[v][0]).join(', ')}`).join('\n');
    const menu = new StringSelectMenuBuilder()
      .setCustomId('rolepick')
      .setPlaceholder('Rolle bearbeiten')
      .addOptions(entries.slice(0, 25).map(([id]) => ({ label: guild.roles.cache.get(id).name.slice(0, 100), value: id })));
    return interaction.reply({
      content: `${text}\n\nWähl eine Rolle aus, um ihre Rechte zu ändern.`,
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: EPHEMERAL,
      allowedMentions: { parse: [] },
    });
  }

  if (commandName === 'blacklist') {
    const sub = interaction.options.getSubcommand();
    const list = getCfg(guild.id).blacklist;
    const quiet = { flags: EPHEMERAL, allowedMentions: { parse: [] } };

    if (sub === 'list') {
      return interaction.reply({ content: list.length ? list.map((id) => `<@${id}>`).join('\n') : 'Niemand ist gesperrt.', ...quiet });
    }
    const user = interaction.options.getUser('user');
    if (sub === 'add') {
      if (list.includes(user.id)) return interaction.reply({ content: `${user} ist schon gesperrt.`, ...quiet });
      saveCfg(guild.id, { blacklist: [...list, user.id] });
      return interaction.reply({ content: `${user} kann keine Tickets mehr öffnen.`, ...quiet });
    }
    if (!list.includes(user.id)) return interaction.reply({ content: `${user} ist nicht gesperrt.`, ...quiet });
    saveCfg(guild.id, { blacklist: list.filter((id) => id !== user.id) });
    return interaction.reply({ content: `${user} darf wieder Tickets öffnen.`, ...quiet });
  }

  // alles ab hier gilt nur in Tickets und nur fürs Team
  const info = parseTopic(interaction.channel);
  if (!info) return interaction.reply({ content: 'Den Befehl kannst du nur in einem Ticket nutzen.', flags: EPHEMERAL });
  const needed = { priority: 'priority', rename: 'rename', add: 'users', remove: 'users' }[commandName];
  if (!can(interaction.member, needed)) return interaction.reply({ content: 'Dafür hast du keine Rechte.', flags: EPHEMERAL });

  if (commandName === 'priority') {
    await interaction.deferReply({ flags: EPHEMERAL });
    const level = PRIORITY[interaction.options.getString('level')];
    const channel = interaction.channel;
    const first = await findTicketMessage(channel);
    if (!first) return interaction.editReply('Die Ticket-Nachricht habe ich nicht gefunden.');

    const newName = `${stripPriority(channel.name)}-${level.slug}`;
    await first.edit(await renderTicket(channel, info, { name: newName }));
    await channel.setName(newName);
    await sortTickets(channel, newName).catch((err) => console.error('Sortieren:', err.message));
    return interaction.editReply(`Priorität: ${level.label}`);
  }

  if (commandName === 'rename') {
    const name = interaction.options.getString('name')
      .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '').slice(0, 90);
    if (!name) {
      return interaction.reply({ content: 'Nimm Buchstaben, Zahlen oder Bindestriche.', flags: EPHEMERAL });
    }
    await interaction.deferReply({ flags: EPHEMERAL });

    // Hat das Ticket schon eine Priorität, bleibt sie am Namensende erhalten.
    const level = priorityOf(interaction.channel.name);
    const full = level ? `${stripPriority(name)}-${level.slug}` : name;

    await interaction.channel.setName(full);
    return interaction.editReply(`Das Ticket heißt jetzt **${full}**.`);
  }

  const target = interaction.options.getUser('user');
  if (commandName === 'add') {
    await interaction.channel.permissionOverwrites.edit(target.id, {
      ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true,
    });
    return interaction.reply(`${target} ist jetzt im Ticket.`);
  }

  if (target.id === info.owner) {
    return interaction.reply({ content: 'Den Ersteller kannst du nicht aus seinem Ticket entfernen.', flags: EPHEMERAL });
  }
  await interaction.channel.permissionOverwrites.delete(target.id);
  return interaction.reply(`${target} wurde entfernt.`);
}

async function onButton(interaction) {
  const [ns, action, arg] = interaction.customId.split(':');
  if (ns !== 'ticket') return;

  if (action === 'open') {
    const type = TYPES[arg];
    if (!type) return;
    if (getCfg(interaction.guild.id).blacklist.includes(interaction.user.id)) {
      return interaction.reply({ content: 'Du bist für Tickets gesperrt.', flags: EPHEMERAL });
    }

    if (!type.modal) {
      await interaction.deferReply({ flags: EPHEMERAL });
      return openTicket(interaction, arg);
    }
    const modal = new ModalBuilder().setCustomId(`ticket:modal:${arg}`).setTitle(type.modal.title);
    for (const f of type.modal.fields) {
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(f.id)
          .setLabel(f.label)
          .setRequired(f.required)
          .setMaxLength(f.max)
          .setStyle(f.style === 'long' ? TextInputStyle.Paragraph : TextInputStyle.Short),
      ));
    }
    return interaction.showModal(modal);
  }

  const info = parseTopic(interaction.channel);
  if (!info) return;
  const isOwner = interaction.user.id === info.owner;

  if (action === 'close' || action === 'confirm') {
    if (!can(interaction.member, 'close') && !isOwner) return interaction.reply({ content: 'Dafür hast du keine Rechte.', flags: EPHEMERAL });
    if (action === 'confirm') {
      await interaction.update({ content: `${ICONS.close} Das Ticket wird geschlossen …`, components: [] });
      return finishTicket(interaction.channel, info, `${interaction.user}`);
    }

    return interaction.reply({
      content: 'Soll das Ticket wirklich geschlossen werden?',
      flags: EPHEMERAL,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket:confirm').setLabel('Ja').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('ticket:cancel').setLabel('Nein').setStyle(ButtonStyle.Secondary),
      )],
    });
  }

  if (action === 'cancel') return interaction.update({ content: 'Alles klar, das Ticket bleibt offen.', components: [] });

  if (action === 'claim') {
    // Das eigene Ticket kann man nicht übernehmen, der Klick bleibt ohne Reaktion.
    if (isOwner) return interaction.deferUpdate();
    if (!can(interaction.member, 'claim')) return interaction.reply({ content: 'Dafür hast du keine Rechte.', flags: EPHEMERAL });
    if (info.claimed) {
      return interaction.reply({ content: `<@${info.claimed}> hat das Ticket schon.`, flags: EPHEMERAL });
    }

    await interaction.deferUpdate();
    await interaction.channel.setTopic(makeTopic(info.owner, info.type, interaction.user.id));
    return interaction.message.edit(await renderTicket(interaction.channel, info, { claimedBy: interaction.user.id }));
  }
}

function permsPrompt(role) {
  const current = getCfg(role.guild.id).roles[role.id] ?? [];
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`perms:${role.id}`)
    .setPlaceholder('Was darf die Rolle?')
    .setMinValues(0)
    .setMaxValues(PERM_KEYS.length)
    .addOptions(PERM_KEYS.map((key) => ({
      label: PERM_LABELS[key][0], description: PERM_LABELS[key][1], value: key, default: current.includes(key),
    })));
  return {
    content: `Was darf ${role}?`,
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

async function onRolePick(interaction) {
  if (!interaction.memberPermissions.has(P.Administrator)) {
    return interaction.reply({ content: 'Das geht nur mit Admin-Rechten.', flags: EPHEMERAL });
  }
  const role = interaction.guild.roles.cache.get(interaction.values[0]);
  if (!role) return interaction.update({ content: 'Die Rolle gibt es nicht mehr.', components: [] });
  return interaction.update({ ...permsPrompt(role), allowedMentions: { parse: [] } });
}

async function onPerms(interaction) {
  const { guild } = interaction;
  if (!interaction.memberPermissions.has(P.Administrator)) {
    return interaction.reply({ content: 'Das geht nur mit Admin-Rechten.', flags: EPHEMERAL });
  }
  const roleId = interaction.customId.split(':')[1];
  const before = staffRoles(guild.id);
  const roles = { ...getCfg(guild.id).roles };

  const values = interaction.values;
  if (values.length && !values.includes('view')) values.unshift('view');
  if (values.length) roles[roleId] = values;
  else delete roles[roleId];
  saveCfg(guild.id, { roles });

  await interaction.deferUpdate();
  await syncRoles(guild, before, staffRoles(guild.id));
  const text = values.length
    ? `<@&${roleId}> darf: ${values.map((v) => PERM_LABELS[v][0]).join(', ')}.`
    : `<@&${roleId}> gehört nicht mehr zum Team.`;
  return interaction.editReply({ content: text, components: [], allowedMentions: { parse: [] } });
}

async function onSayPing(interaction) {
  const key = interaction.customId.slice(8);
  const data = sayCache.get(key);
  if (!data) return interaction.update({ content: 'Abgelaufen. Nochmal `/sayping` benutzen.', components: [] });
  data.ts = Date.now();
  const anzahl = data.anzahl || 40;
  await interaction.deferUpdate();

  let picked = [];
  let err = null;
  try {
    const guild = interaction.guild ?? await client.guilds.fetch(data.guildId);
    const members = await guild.members.fetch({ limit: 1000 });
    const humans = members.filter((m) => !m.user.bot);
    const arr = [...humans.values()];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    picked = arr.slice(0, Math.min(anzahl, arr.length));
  } catch (e) {
    err = e;
  }

  let sent = false;
  let lastErr = err;
  if (picked.length) {
    const mentions = picked.map((m) => `<@${m.id}>`).join(' ');
    try {
      await interaction.followUp({
        content: `${data.text}\n${mentions}`,
        allowedMentions: { users: picked.map((m) => m.id) },
      });
      sent = true;
      data.total = (data.total || 0) + 1;
    } catch (e) {
      lastErr = e;
    }
  }

  const button = new ButtonBuilder()
    .setCustomId(`sayping:${key}`)
    .setLabel(`Nochmal ${anzahl} pingen`)
    .setStyle(ButtonStyle.Danger);
  const tail = sent
    ? `Runde ${data.total} gesendet mit ${picked.length} Pings.`
    : `Fehler: ${lastErr?.rawError?.message || lastErr?.message || 'kein Member gefunden (Server Members Intent an?)'}`;
  return interaction.editReply({
    content: `**Vorschau:**\n>>> ${data.text}\n\n${tail}`,
    components: [new ActionRowBuilder().addComponents(button)],
    allowedMentions: { parse: [] },
  });
}

async function onSay(interaction) {
  const key = interaction.customId.slice(4);
  const data = sayCache.get(key);
  if (!data) return interaction.update({ content: 'Abgelaufen. Nochmal `/say` benutzen.', components: [] });
  data.ts = Date.now();
  const count = 5;
  await interaction.deferUpdate();
  let ok = 0;
  let total = data.total || 0;
  let lastErr = null;
  for (let n = 0; n < count; n++) {
    try {
      await interaction.followUp({ content: data.text, allowedMentions: { parse: ['users', 'roles', 'everyone'] } });
      ok++;
      total++;
    } catch (err) {
      lastErr = err;
    }
  }
  data.total = total;
  const button = new ButtonBuilder()
    .setCustomId(`say:${key}`)
    .setLabel('Nochmal 5x senden')
    .setStyle(ButtonStyle.Primary);
  const tail = ok === count ? '' : ` (Fehler: ${lastErr?.rawError?.message || lastErr?.message || 'unbekannt'})`;
  return interaction.editReply({
    content: `**Vorschau:**\n>>> ${data.text}\n\n${ok}/${count} gesendet. Gesamt: ${total}.${tail}`,
    components: [new ActionRowBuilder().addComponents(button)],
  });
}

async function onModal(interaction) {
  const key = interaction.customId.split(':')[2];
  const type = TYPES[key];
  if (!type?.modal) return;

  await interaction.deferReply({ flags: EPHEMERAL });
  const answers = type.modal.fields
    .map((f) => ({ label: f.label, value: interaction.fields.getTextInputValue(f.id).trim() }))
    .filter((a) => a.value);
  return openTicket(interaction, key, answers);
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) await onCommand(interaction);
    else if (interaction.isButton() && interaction.customId.startsWith('say:')) await onSay(interaction);
    else if (interaction.isButton() && interaction.customId.startsWith('sayping:')) await onSayPing(interaction);
    else if (interaction.isButton()) await onButton(interaction);
    else if (interaction.isStringSelectMenu() && interaction.customId.startsWith('perms:')) await onPerms(interaction);
    else if (interaction.isStringSelectMenu() && interaction.customId === 'rolepick') await onRolePick(interaction);
    else if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket:modal:')) await onModal(interaction);
  } catch (err) {
    console.error(err);
    const reply = { content: 'Da ist etwas schiefgelaufen. Probier es gleich noch einmal.', flags: EPHEMERAL };
    const send = interaction.deferred || interaction.replied ? 'followUp' : 'reply';
    interaction[send](reply).catch(() => {});
  }
});

client.on(Events.GuildMemberAdd, (member) => onMemberJoin(member).catch((err) => console.error('Welcome:', err)));

// Beitritte meldet Discord nur mit dem "Server Members Intent". Ohne Freischaltung im
// Developer Portal würde der Login scheitern, deshalb fragen wir vorher nach.
async function start() {
  try {
    const app = await new REST().setToken(DISCORD_TOKEN).get(Routes.currentApplication());
    membersIntent = (app.flags & (ApplicationFlags.GatewayGuildMembers | ApplicationFlags.GatewayGuildMembersLimited)) !== 0;
  } catch (err) {
    console.error('Intents nicht geprüft:', err.message);
  }
  if (membersIntent) client.options.intents = client.options.intents.add(GatewayIntentBits.GuildMembers);
  else console.warn('Server Members Intent ist aus: Welcome und Auto-Rolle reagieren nicht.');
  await client.login(DISCORD_TOKEN);
}

process.on('unhandledRejection', (err) => console.error(err));
start();
