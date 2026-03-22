// Website categorization for LifeTimeStat
// Shared between background.js (via importScripts) and popup/dashboard (via <script> tag)

const CATEGORIES = {
  'Social Media': {
    color: '#ec4899',
    icon: '💬',
    domains: [
      'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'tiktok.com',
      'snapchat.com', 'pinterest.com', 'tumblr.com', 'reddit.com', 'discord.com',
      'telegram.org', 'web.telegram.org', 'whatsapp.com', 'web.whatsapp.com',
      'messenger.com', 'threads.net', 'mastodon.social', 'bsky.app',
      'linkedin.com', 'vk.com', 'weibo.com', 'wechat.com'
    ]
  },
  'Entertainment': {
    color: '#f59e0b',
    icon: '🎬',
    domains: [
      'youtube.com', 'netflix.com', 'twitch.tv', 'hulu.com', 'disneyplus.com',
      'max.com', 'hbomax.com', 'peacocktv.com', 'primevideo.com', 'paramountplus.com',
      'crunchyroll.com', 'funimation.com', 'vimeo.com', 'dailymotion.com',
      'spotify.com', 'soundcloud.com', 'pandora.com', 'deezer.com',
      'music.apple.com', 'music.youtube.com', 'tidal.com',
      'twitch.tv', 'kick.com', 'rumble.com'
    ]
  },
  'News': {
    color: '#10b981',
    icon: '📰',
    domains: [
      'cnn.com', 'bbc.com', 'bbc.co.uk', 'nytimes.com', 'theguardian.com',
      'reuters.com', 'apnews.com', 'washingtonpost.com', 'foxnews.com',
      'nbcnews.com', 'cbsnews.com', 'usatoday.com', 'wsj.com', 'bloomberg.com',
      'techcrunch.com', 'theverge.com', 'engadget.com', 'arstechnica.com',
      'wired.com', 'vice.com', 'buzzfeed.com', 'huffpost.com', 'politico.com',
      'axios.com', 'theatlantic.com', 'slate.com', 'vox.com', 'mashable.com',
      'businessinsider.com', 'fortune.com', 'economist.com', 'time.com'
    ]
  },
  'Shopping': {
    color: '#8b5cf6',
    icon: '🛍️',
    domains: [
      'amazon.com', 'ebay.com', 'etsy.com', 'walmart.com', 'target.com',
      'aliexpress.com', 'alibaba.com', 'wish.com', 'wayfair.com',
      'bestbuy.com', 'newegg.com', 'bhphotovideo.com', 'adorama.com',
      'zappos.com', 'macys.com', 'nordstrom.com', 'gap.com', 'zara.com',
      'hm.com', 'uniqlo.com', 'asos.com', 'shein.com', 'temu.com',
      'shopify.com', 'shop.app', 'overstock.com', 'costco.com'
    ]
  },
  'Productivity': {
    color: '#3b82f6',
    icon: '💼',
    domains: [
      'google.com', 'docs.google.com', 'drive.google.com', 'sheets.google.com',
      'slides.google.com', 'mail.google.com', 'calendar.google.com',
      'gmail.com', 'outlook.com', 'office.com', 'microsoft.com', 'office365.com',
      'notion.so', 'notion.com', 'slack.com', 'zoom.us', 'meet.google.com',
      'teams.microsoft.com', 'trello.com', 'asana.com', 'monday.com', 'clickup.com',
      'dropbox.com', 'onedrive.live.com', 'box.com', 'airtable.com',
      'figma.com', 'canva.com', 'miro.com', 'loom.com', 'linear.app',
      'github.com', 'gitlab.com', 'bitbucket.org', 'jira.atlassian.com'
    ]
  },
  'Education': {
    color: '#14b8a6',
    icon: '📚',
    domains: [
      'wikipedia.org', 'coursera.org', 'udemy.com', 'edx.org', 'khanacademy.org',
      'duolingo.com', 'skillshare.com', 'masterclass.com', 'brilliant.org',
      'medium.com', 'quora.com', 'stackoverflow.com', 'stackexchange.com',
      'developer.mozilla.org', 'w3schools.com', 'freecodecamp.org',
      'codecademy.com', 'leetcode.com', 'hackerrank.com', 'codewars.com',
      'pluralsight.com', 'lynda.com', 'udacity.com', 'mit.edu', 'coursera.org',
      'wolframalpha.com', 'scholar.google.com', 'researchgate.net'
    ]
  },
  'Finance': {
    color: '#f97316',
    icon: '💰',
    domains: [
      'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citibank.com',
      'paypal.com', 'venmo.com', 'cashapp.com', 'zelle.com',
      'coinbase.com', 'binance.com', 'kraken.com', 'crypto.com',
      'robinhood.com', 'fidelity.com', 'schwab.com', 'etrade.com', 'tdameritrade.com',
      'mint.com', 'creditkarma.com', 'nerdwallet.com', 'personalcapital.com',
      'turbotax.com', 'hrblock.com', 'irs.gov'
    ]
  },
  'Gaming': {
    color: '#a855f7',
    icon: '🎮',
    domains: [
      'store.steampowered.com', 'steampowered.com', 'epicgames.com',
      'roblox.com', 'minecraft.net', 'leagueoflegends.com', 'dota2.com',
      'battle.net', 'ea.com', 'ubisoft.com', 'playstation.com', 'xbox.com',
      'nintendo.com', 'gog.com', 'itch.io', 'chess.com', 'lichess.org',
      'pogo.com', 'kongregate.com', 'newgrounds.com', 'coolmathgames.com',
      'twitch.tv', 'gamespot.com', 'ign.com', 'metacritic.com'
    ]
  }
};

const CATEGORY_NAMES = Object.keys(CATEGORIES);
const OTHER_CATEGORY = { color: '#6b7280', icon: '🌐' };

function getCategory(domain) {
  if (!domain) return 'Other';
  const lower = domain.toLowerCase();
  for (const [name, info] of Object.entries(CATEGORIES)) {
    for (const d of info.domains) {
      if (lower === d || lower.endsWith('.' + d) || d.endsWith('.' + lower)) {
        return name;
      }
    }
  }
  return 'Other';
}

function getCategoryColor(category) {
  return CATEGORIES[category]?.color || OTHER_CATEGORY.color;
}

function getCategoryIcon(category) {
  return CATEGORIES[category]?.icon || OTHER_CATEGORY.icon;
}

function formatTime(ms) {
  if (!ms || ms < 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  } else if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

function formatTimeShort(ms) {
  if (!ms || ms < 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${totalSec}s`;
}

function getDateKey(date) {
  const d = date || new Date();
  return `activity_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getTodayKey() {
  return getDateKey(new Date());
}

function getDomainDisplayName(domain) {
  const names = {
    'youtube.com': 'YouTube',
    'google.com': 'Google',
    'facebook.com': 'Facebook',
    'instagram.com': 'Instagram',
    'twitter.com': 'Twitter',
    'x.com': 'X (Twitter)',
    'reddit.com': 'Reddit',
    'netflix.com': 'Netflix',
    'amazon.com': 'Amazon',
    'wikipedia.org': 'Wikipedia',
    'github.com': 'GitHub',
    'linkedin.com': 'LinkedIn',
    'twitch.tv': 'Twitch',
    'spotify.com': 'Spotify',
    'discord.com': 'Discord',
    'tiktok.com': 'TikTok',
    'pinterest.com': 'Pinterest',
    'snapchat.com': 'Snapchat',
    'whatsapp.com': 'WhatsApp',
    'mail.google.com': 'Gmail',
    'docs.google.com': 'Google Docs',
    'drive.google.com': 'Google Drive',
    'notion.so': 'Notion',
    'slack.com': 'Slack',
    'zoom.us': 'Zoom',
    'stackoverflow.com': 'Stack Overflow',
    'medium.com': 'Medium'
  };
  return names[domain] || domain.replace(/\.(com|org|net|io|co|tv|app)$/, '').replace(/[-_.]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
