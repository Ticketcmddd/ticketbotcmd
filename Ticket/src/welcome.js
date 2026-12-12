const path = require('node:path');
const {
  MessageFlags, AttachmentBuilder, ContainerBuilder, TextDisplayBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder,
  ChannelType, PermissionFlagsBits: P, SlashCommandBuilder,
} = require('discord.js');
const { getCfg, saveCfg } = require('./store');

const EPHEMERAL = MessageFlags.Ephemeral;

// Rollen mit diesen Rechten bekommt niemand automatisch.
const DANGEROUS = [
  P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks,
  P.ManageMessages, P.KickMembers, P.BanMembers, P.ModerateMembers, P.MentionEveryone,
];

const welcomeCommand = new SlashCommandBuilder()
  .setName('welcome')
  .setDescription('Welcome message and auto role for new members')
  .setDefaultMemberPermissions(P.Administrator)
  .addSubcommand((c) => c.setName('setup').setDescription('Set the welcome channel and auto role')
    .addChannelOption((o) => o.setName('channel').setDescription('Welcome channel').setRequired(true)
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addRoleOption((o) => o.setName('role').setDescription('Role every new member gets (empty = none)')))
  .addSubcommand((c) => c.setName('off').setDescription('Turn welcome message and auto role off'))
  .addSubcommand((c) => c.setName('test').setDescription('Preview the welcome message (only you see it)'));

function welcomeMessage(userId) {
  const banner = new AttachmentBuilder(path.join(__dirname, '..', 'assets', 'welcome.png'), { name: 'welcome.png' });
  const box = new ContainerBuilder()
    .setAccentColor(0x7a14eb)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://welcome.png')),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## Welcome to WYN-HQ\nHey <@${userId}>, schön dass du da bist!`,
    ));
  return { flags: MessageFlags.IsComponentsV2, components: [box], files: [banner] };
}

// Gibt den Grund zurück, warum die Rolle nicht geht, sonst null.
function roleProblem(role) {
  const me = role.guild.members.me;
  if (role.id === role.guild.id) return '@everyone geht hier nicht.';
  if (role.managed) return 'Diese Rolle verwaltet Discord oder ein Bot, die kann man nicht vergeben.';
  if (DANGEROUS.some((perm) => role.permissions.has(perm, false))) {
    return 'Diese Rolle hat Admin- oder Mod-Rechte, die bekommt niemand automatisch.';
  }
  if (!me.permissions.has(P.ManageRoles)) return 'Mir fehlt das Recht "Rollen verwalten".';
  if (role.comparePositionTo(me.roles.highest) >= 0) {
    return `Zieh meine Rolle in den Servereinstellungen über ${role}.`;
  }
  return null;
}

async function onWelcomeCommand(interaction, { membersIntent }) {
  const { guild } = interaction;
  const sub = interaction.options.getSubcommand();
  const quiet = { flags: EPHEMERAL, allowedMentions: { parse: [] } };

  if (sub === 'off') {
    saveCfg(guild.id, { welcomeChannelId: null, welcomeRoleId: null });
    return interaction.reply({ content: 'Welcome ist aus.', ...quiet });
  }

  if (sub === 'test') {
    const message = welcomeMessage(interaction.user.id);
    return interaction.reply({ ...message, flags: message.flags | EPHEMERAL, allowedMentions: { parse: [] } });
  }

  const channel = interaction.options.getChannel('channel');
  const role = interaction.options.getRole('role');
  if (!channel.permissionsFor(guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.AttachFiles])) {
    return interaction.reply({ content: `In ${channel} darf ich nicht schreiben oder keine Dateien senden.`, ...quiet });
  }
  const problem = role && roleProblem(role);
  if (problem) return interaction.reply({ content: problem, ...quiet });

  saveCfg(guild.id, { welcomeChannelId: channel.id, welcomeRoleId: role?.id ?? null });
  const lines = [`Welcome kommt in ${channel}.`, role ? `Neue Mitglieder bekommen ${role}.` : 'Keine automatische Rolle.'];
  if (!membersIntent) {
    lines.push('⚠️ Noch passiert beim Beitreten nichts: Im Developer Portal fehlt der **Server Members Intent**. Danach den Bot neu starten.');
  }
  return interaction.reply({ content: lines.join('\n'), ...quiet });
}

async function onMemberJoin(member) {
  const { welcomeChannelId, welcomeRoleId } = getCfg(member.guild.id);

  // Rolle und Nachricht laufen getrennt, damit ein Fehler das andere nicht verhindert.
  const role = member.guild.roles.cache.get(welcomeRoleId);
  if (role && !member.user.bot) {
    const problem = roleProblem(role);
    if (problem) console.error(`Auto-Rolle ${role.name}: ${problem}`);
    else await member.roles.add(role).catch((err) => console.error('Auto-Rolle:', err.message));
  }

  const channel = member.guild.channels.cache.get(welcomeChannelId);
  if (channel) {
    await channel.send({ ...welcomeMessage(member.id), allowedMentions: { users: [member.id] } })
      .catch((err) => console.error('Welcome:', err.message));
  }
}

module.exports = { welcomeCommand, onWelcomeCommand, onMemberJoin };
