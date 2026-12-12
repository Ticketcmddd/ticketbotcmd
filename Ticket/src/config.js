const { ButtonStyle } = require('discord.js');

// Die drei Ticket-Typen vom Panel. Die Emojis kommen beim Start aus assets/emojis.
const TYPES = {
  support: {
    label: 'Allgemeiner Support',
    emoji: '🎫', emojiName: 'ticket_support',
    style: ButtonStyle.Primary,
    desc: 'Fragen & allgemeine Probleme',
    modal: null,
  },
  report: {
    label: 'Nutzermeldung',
    emoji: '🚨', emojiName: 'ticket_report',
    style: ButtonStyle.Danger,
    desc: 'Regelverstoß melden',
    modal: {
      title: 'Nutzermeldung',
      fields: [
        { id: 'user', label: 'Wen möchtest du melden?', style: 'short', required: true, max: 100 },
        { id: 'reason', label: 'Was ist passiert?', style: 'long', required: true, max: 1000 },
        { id: 'proof', label: 'Beweise (Links zu Screenshots/Clips)', style: 'long', required: false, max: 500 },
      ],
    },
  },
  application: {
    label: 'Bewerbung',
    emoji: '📝', emojiName: 'ticket_application',
    style: ButtonStyle.Success,
    desc: 'Bewirb dich als Teammitglied',
    modal: {
      title: 'Bewerbung',
      fields: [
        { id: 'age', label: 'Wie alt bist du?', style: 'short', required: true, max: 3 },
        { id: 'role', label: 'Als was möchtest du dich bewerben?', style: 'short', required: true, max: 100 },
        { id: 'why', label: 'Warum möchtest du ins Team?', style: 'long', required: true, max: 1000 },
        { id: 'exp', label: 'Erfahrung', style: 'long', required: false, max: 1000 },
      ],
    },
  },
};

module.exports = { TYPES };
