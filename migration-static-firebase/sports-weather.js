const element = id => document.getElementById(id);
const sports = ['cricket', 'football'];
const feeds = Object.fromEntries(sports.map(sport => [sport, { matches: [], index: 0, error: false, showingResults: false }]));
const labels = { cricket: 'Cricket', football: 'Football' };
let scoresLoading = false;
let location = null;
let weatherLoading = false;

async function getJson(url, timeout = 10000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

function isLive(match) {
  const status = String(match.status || match.status_text || '').toLowerCase();
  if (/not.?started|scheduled|upcoming|finished|complete|ended|result|cancel|postpon|abandon|full.?time/.test(status)) return false;
  return /\blive\b|in.?progress|playing|\bstarted\b|\bongoing\b|half.?time/.test(status);
}

function matchTime(match) {
  const value = match.time || match.start_time || match.kickoff || match.date;
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : 0;
}

function matchStatus(match) {
  if (isLive(match)) return 'Live';
  const status = String(match.status || match.status_text || '').toLowerCase();
  if (/cancel|postpon|abandon/.test(status)) return 'Cancelled';
  if (/finished|complete|ended|result|full.?time/.test(status)) return 'Final';
  if (/scheduled|upcoming|not.?started/.test(status)) return 'Upcoming';
  return 'Recent';
}

function teamName(value) {
  return typeof value === 'string' ? value : value?.name || value?.display_name || 'Team';
}

function scoreText(value) {
  if (value === null || value === undefined || value === '' || value === '-') return '–';
  if (typeof value === 'object') return value.text || value.display || value.score || '–';
  return String(value);
}

function renderSport(sport) {
  const card = element(`${sport}-score`);
  if (!card) return;
  const feed = feeds[sport];
  card.replaceChildren();
  const heading = document.createElement('div');
  heading.className = 'score-card-heading';
  const title = document.createElement('h4');
  title.textContent = labels[sport];
  heading.append(title);
  card.append(heading);
  const match = feed.matches[feed.index % feed.matches.length];
  if (!match) {
    const message = document.createElement('p');
    message.className = 'score-message';
    message.textContent = feed.error ? 'Scores temporarily unavailable.' : 'No recent or live matches available.';
    card.append(message);
    return;
  }
  const status = document.createElement('span');
  status.className = `score-badge${isLive(match) ? ' is-live' : ''}`;
  status.textContent = matchStatus(match);
  heading.append(status);
  const home = match.home ?? match.home_team ?? match.team1;
  const away = match.away ?? match.away_team ?? match.team2;
  const homeScore = match.home_score ?? match.score?.home ?? match.team1_score;
  const awayScore = match.away_score ?? match.score?.away ?? match.team2_score;
  for (const [team, score] of [[home, homeScore], [away, awayScore]]) {
    const row = document.createElement('div');
    row.className = 'score-teams';
    const name = document.createElement('span');
    name.textContent = teamName(team);
    const points = document.createElement('strong');
    points.textContent = scoreText(score);
    row.append(name, points);
    card.append(row);
  }
  const detail = document.createElement('p');
  detail.className = 'score-kickoff';
  const competition = typeof match.competition === 'string' ? match.competition : match.competition?.name;
  detail.textContent = competition || (matchTime(match) ? new Date(matchTime(match)).toLocaleString('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  if (detail.textContent) card.append(detail);
  if (feed.showingResults) {
    const note = document.createElement('p');
    note.className = 'score-kickoff';
    note.textContent = 'Latest result · No live score available';
    card.append(note);
  }
  if (isLive(match) && scoreText(homeScore) === '–' && scoreText(awayScore) === '–') {
    const pending = document.createElement('p');
    pending.className = 'score-kickoff';
    pending.textContent = 'Awaiting score from provider';
    card.append(pending);
  }
  card.classList.toggle('is-live', isLive(match));
}

async function loadScores() {
  if (scoresLoading) return;
  scoresLoading = true;
  await Promise.all(sports.map(async sport => {
    const feed = feeds[sport];
    try {
      const data = await getJson(`https://sportscore.com/api/widget/matches/?sport=${sport}&limit=50&src=yugantarnews`);
      const matches = Array.isArray(data.matches) ? data.matches : [];
      // Keep real live matches first, then show the most recent result or fixture.
      const hasScore = match => scoreText(match.home_score ?? match.score?.home ?? match.team1_score) !== '–' || scoreText(match.away_score ?? match.score?.away ?? match.team2_score) !== '–';
      const newestFirst = (a, b) => matchTime(b) - matchTime(a);
      const live = matches.filter(match => isLive(match) && hasScore(match)).sort(newestFirst);
      const results = matches.filter(match => matchStatus(match) === 'Final' && hasScore(match)).sort(newestFirst);
      const pendingLive = matches.filter(isLive).sort(newestFirst);
      const upcoming = matches.filter(match => matchStatus(match) === 'Upcoming' && matchTime(match) >= Date.now()).sort((a, b) => matchTime(a) - matchTime(b));
      feed.showingResults = !live.length && results.length > 0;
      feed.matches = live.length ? live : results.length ? results : pendingLive.length ? pendingLive : upcoming;
      feed.index = Math.min(feed.index, Math.max(0, feed.matches.length - 1));
      feed.error = false;
    } catch (error) {
      console.warn(`${labels[sport]} scores unavailable`, error);
      feed.matches = [];
      feed.error = true;
    }
    renderSport(sport);
  }));
  element('score-updated').textContent = sports.every(sport => feeds[sport].error)
    ? 'Update failed' : `Checked ${new Date().toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
  scoresLoading = false;
}

async function detectLocation() {
  const coords = await new Promise(resolve => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      position => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 300000, enableHighAccuracy: false }
    );
    window.setTimeout(() => resolve(null), 10000);
  });
  if (coords) {
    let name = 'Your location';
    try {
      const data = await getJson(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.latitude}&longitude=${coords.longitude}&localityLanguage=en`);
      name = data.city || data.locality || data.principalSubdivision || name;
    } catch (error) { console.warn('Location name unavailable', error); }
    return { ...coords, name, approximate: false };
  }
  // IP location is approximate and is used when browser location is unavailable.
  const data = await getJson('https://ipwho.is/');
  if (!data.success || !Number.isFinite(data.latitude) || !Number.isFinite(data.longitude)) throw new Error('Location unavailable');
  return { latitude: data.latitude, longitude: data.longitude, name: data.city || data.region || data.country || 'Your area', approximate: true };
}

async function loadWeather() {
  if (weatherLoading) return;
  weatherLoading = true;
  const title = element('local-weather-title');
  const reading = element('weather-reading');
  const status = element('weather-status');
  try {
    if (!location) location = await detectLocation();
    title.textContent = location.name;
    const params = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude, current: 'temperature_2m,is_day,weather_code', timezone: 'auto' });
    const data = await getJson(`https://api.open-meteo.com/v1/forecast?${params}`);
    const temp = data.current?.temperature_2m;
    if (typeof temp !== 'number' || !Number.isFinite(temp)) throw new Error('Temperature unavailable');
    reading.textContent = `${Math.round(temp)}°C`;
    const icon = element('weather-icon');
    const code = data.current.weather_code;
    const night = data.current.is_day === 0;
    icon.textContent = code >= 95 ? '⛈' : code >= 71 ? '❄' : code >= 51 ? '☂' : code >= 3 ? '☁' : code > 0 ? (night ? '☾' : '◐') : (night ? '☾' : '☀');
    icon.classList.toggle('is-night', night);
    status.textContent = `${location.approximate ? 'Approximate location · ' : ''}Updated ${new Date().toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
  } catch (error) {
    console.warn('Local weather unavailable', error);
    reading.textContent = 'Weather unavailable';
    status.textContent = location ? 'Will retry automatically.' : 'Location unavailable. Check browser location settings.';
  } finally {
    weatherLoading = false;
  }
}

export function bindScoresWeather() {
  loadScores();
  loadWeather();
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    sports.forEach(sport => {
      const feed = feeds[sport];
      if (feed.matches.length > 1) { feed.index = (feed.index + 1) % feed.matches.length; renderSport(sport); }
    });
  }, 12000);
  window.setInterval(() => { if (document.visibilityState === 'visible') loadScores(); }, 90000);
  window.setInterval(() => { if (document.visibilityState === 'visible') loadWeather(); }, 600000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { loadScores(); loadWeather(); }
  });
}
