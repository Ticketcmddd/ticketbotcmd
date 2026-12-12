const path = require('node:path');
const {
  MessageFlags, AttachmentBuilder, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, PermissionFlagsBits: P, SlashCommandBuilder,
} = require('discord.js');

// Texte der Serverregeln. Discord erlaubt höchstens 4000 Zeichen pro Nachricht.
const RULES = [
  ['Respekt', 'Behandle alle respektvoll. Beleidigungen, Mobbing, Rassismus, Sexismus und jede Form von Diskriminierung sind verboten.'],
  ['Kein Spam', 'Kein Spam, keine Kettennachrichten, kein unnötiges Pingen und keine Nachrichten nur in Großbuchstaben.'],
  ['Keine Werbung', 'Werbung für andere Server, Kanäle oder Produkte ist ohne Erlaubnis des Teams verboten. Das gilt auch für Privatnachrichten an Mitglieder.'],
  ['Angemessene Inhalte', 'Keine NSFW-, gewaltverherrlichenden, verstörenden oder illegalen Inhalte. Das gilt auch für Profilbilder, Namen und Status.'],
  ['Richtige Kanäle', 'Schreib in den passenden Kanal. Bot-Befehle, Memes, Handel und Spielersuche gehören jeweils in ihre eigenen Kanäle.'],
  ['Datenschutz', 'Teil keine persönlichen Daten von dir oder anderen (Adresse, Telefonnummer, echte Namen, Fotos). Doxxing führt zum sofortigen Bann.'],
  ['Voice-Chat', 'Keine Soundboards, kein Schreien und keine Stimmverzerrer, um andere zu stören. Wer andere ohne ihr Einverständnis aufnimmt, wird gebannt.'],
  ['Handel und Betrug', 'Scamming beim Handeln ist verboten. Das Team haftet nicht für Tauschgeschäfte zwischen Mitgliedern.'],
  ['Cheats und Hacks', 'Kein Teilen oder Bewerben von Cheats, Hacks, Exploits oder gecrackter Software.'],
  ['Team', 'Anweisungen des Teams sind zu befolgen. Wenn du mit einer Entscheidung nicht einverstanden bist, diskutier das per Privatnachricht oder im #support-feedback und nicht öffentlich im Chat.'],
  ['Accounts', 'Zweitaccounts zum Umgehen von Strafen sind verboten. Wer sich als Teammitglied oder als jemand anderes ausgibt, wird bestraft.'],
  ['Discord-Richtlinien', 'Es gelten zusätzlich die Nutzungsbedingungen und Community-Richtlinien von Discord: https://discord.com/guidelines'],
];

const rulesCommand = new SlashCommandBuilder()
  .setName('sendrules')
  .setDescription('Post the server rules in this channel')
  .setDefaultMemberPermissions(P.Administrator);

function rulesMessage() {
  const banner = new AttachmentBuilder(path.join(__dirname, '..', 'assets', 'rules.png'), { name: 'rules.png' });
  const text = RULES.map(([title, body], i) => `**§${i + 1} ${title}**\n${body}`).join('\n\n');
  const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large).setDivider(true);

  const box = new ContainerBuilder()
    .setAccentColor(0x7a14eb)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## Serverregeln'))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text))
    .addSeparatorComponents(divider())
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://rules.png')),
    );

  return { flags: MessageFlags.IsComponentsV2, components: [box], files: [banner], allowedMentions: { parse: [] } };
}

async function onRulesCommand(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.channel.send(rulesMessage());
  return interaction.editReply('Die Regeln sind gepostet.');
}

module.exports = { rulesCommand, rulesMessage, onRulesCommand };
