#!/usr/bin/env node
// Roku playlist generator, migrated from app-m3u-generator (generate_roku_m3u).
// Kept separate from index.js so the Pluto generation is untouched.

const fs = require('fs');
const path = require('path');
const axios = require('axios');

process.title = 'roku scraper';

const CHANNELS_URL = 'https://i.mjh.nz/Roku/.channels.json';
const EPG_URL = 'https://github.com/matthuisman/i.mjh.nz/raw/master/Roku/all.xml.gz';
const OUTPUT_FILE = path.join(__dirname, 'output', 'roku_all.m3u');
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT = 30000;

// Map granular Roku genre tags to consolidated group names
const ROKU_GROUP_MAP = {
  // News & Weather
  'News': 'News', 'Newsmagazine': 'News', 'Special': 'News', 'Politics': 'News',
  'Weather': 'Weather',

  // Sports (general)
  'Sports': 'Sports', 'Sports Talk': 'Sports', 'Olympics': 'Sports',
  'Action Sports': 'Sports', 'Action': 'Sports',

  // Sports (specific - fold into Sports)
  'Baseball': 'Sports', 'Basketball': 'Sports', 'Football': 'Sports',
  'Soccer': 'Sports', 'Hockey': 'Sports', 'Tennis': 'Sports', 'Golf': 'Sports',
  'Boxing': 'Sports', 'Mixed Martial Arts': 'Sports', 'Martial Arts': 'Sports',
  'Wrestling': 'Sports', 'Rugby': 'Sports', 'Volleyball': 'Sports',
  'Skateboarding': 'Sports', 'Snowboarding': 'Sports', 'Surfing': 'Sports',
  'Cycling': 'Sports', 'Bicycle': 'Sports', 'Bmx Racing': 'Sports',
  'Bullfighting': 'Sports', 'Rodeo': 'Sports', 'Western': 'Sports',
  'Fishing': 'Sports', 'Hunting': 'Sports', 'Outdoors': 'Sports',
  'Boat Racing': 'Sports', 'Drag Racing': 'Sports', 'Motorsports': 'Sports',
  'Motorcycle': 'Sports', 'Motorcycle Racing': 'Sports',
  'Judo': 'Sports', 'Karate': 'Sports', 'Billiards': 'Sports',

  // Auto
  'Auto': 'Auto & Motorsports', 'Auto Racing': 'Auto & Motorsports',

  // Movies
  'Adventure': 'Movies', 'Thriller': 'Movies', 'Suspense': 'Movies',
  'Science Fiction': 'Movies', 'Fantasy': 'Movies', 'Horror': 'Movies',

  // TV / Entertainment
  'Entertainment': 'TV & Entertainment', 'Sitcom': 'TV & Entertainment',
  'Drama': 'TV & Entertainment', 'Soap': 'TV & Entertainment',
  'Talk': 'TV & Entertainment', 'Reality': 'TV & Entertainment',
  'Comedy Drama': 'TV & Entertainment', 'History': 'TV & Entertainment',

  // Comedy
  'Comedy': 'Comedy', 'Romantic Comedy': 'Comedy',

  // Romance
  'Romance': 'Romance',

  // Documentary
  'Documentary': 'Documentary', 'Nature': 'Documentary',

  // Music
  'Music': 'Music',

  // Anime
  'Anime': 'Anime',

  // Gaming & Tech
  'Gaming': 'Gaming & Tech', 'Computers': 'Gaming & Tech',
  'Esports': 'Gaming & Tech',

  // Faith
  'Faith': 'Faith & Family', 'Religious': 'Faith & Family',
  'Family': 'Faith & Family',

  // Health
  'Health': 'Health', 'Medical': 'Health',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchChannels(retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await axios.get(CHANNELS_URL, {
        headers: { 'User-Agent': USER_AGENT },
        timeout: REQUEST_TIMEOUT,
      });
      return response.data;
    } catch (error) {
      const status = error.response && error.response.status;
      console.error(`Fetch failed (attempt ${attempt}): ${error.message}`);
      if (attempt < retries) {
        await sleep(status === 429 ? attempt * 10000 + Math.random() * 5000 : 5000);
      }
    }
  }
  return null;
}

function formatExtinf(channelId, tvgId, tvgChno, tvgName, tvgLogo, groupTitle, displayName) {
  const chno = tvgChno && /^\d+$/.test(String(tvgChno)) ? String(tvgChno) : '';
  const name = String(tvgName || '').replace(/"/g, "'");
  const group = String(groupTitle || '').replace(/"/g, "'");
  const display = String(displayName || '').replace(/,/g, '');
  return `#EXTINF:-1 channel-id="${channelId}" tvg-id="${tvgId}" tvg-chno="${chno}" tvg-name="${name}" tvg-logo="${tvgLogo || ''}" group-title="${group}",${display}\n`;
}

async function generateRoku() {
  const data = await fetchChannels();
  if (!data || !data.channels || Object.keys(data.channels).length === 0) {
    throw new Error('No Roku channels returned; keeping the existing playlist.');
  }

  const groupMap = new Map();
  for (const [channelId, channel] of Object.entries(data.channels)) {
    const ch = channel || {};
    const rawGroup = ch.groups && ch.groups.length ? ch.groups[0] : 'Other';
    const group = ROKU_GROUP_MAP[rawGroup] || rawGroup;
    if (!groupMap.has(group)) groupMap.set(group, []);
    groupMap.get(group).push([channelId, ch]);
  }

  const outputLines = [`#EXTM3U url-tvg="${EPG_URL}"\n`];
  let count = 0;
  for (const group of [...groupMap.keys()].sort()) {
    const channels = groupMap.get(group).sort((a, b) => {
      const nameA = String(a[1].name || '').toLowerCase();
      const nameB = String(b[1].name || '').toLowerCase();
      return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
    });
    for (const [channelId, ch] of channels) {
      outputLines.push(formatExtinf(channelId, channelId, ch.chno, ch.name, ch.logo, group, ch.name));
      outputLines.push(`https://jmp2.uk/rok-${channelId}.m3u8\n`);
      count++;
    }
  }

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, outputLines.join(''), 'utf8');
  console.log(`Roku playlist generated: output/roku_all.m3u (${count} channels)`);
}

if (require.main === module) {
  generateRoku().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { generateRoku, formatExtinf, ROKU_GROUP_MAP };
