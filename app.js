/**
 * Weekly Weather App
 *
 * Uses the OpenWeatherMap API (free tier):
 *   - Geocoding API  — converts ZIP + country to lat/lon
 *   - Forecast API   — returns 3-hour slots for 5 days (40 entries)
 *   - Current Weather API — today's live conditions
 *
 * SETUP: Replace the placeholder below with your own key from
 *        https://openweathermap.org/api  (free sign-up, ~2 min).
 */

const API_KEY = 'YOUR_OPENWEATHERMAP_API_KEY'; // <-- replace this

// ============================================================
// DOM References
// ============================================================
const searchForm       = document.getElementById('search-form');
const zipInput         = document.getElementById('zip-input');
const countrySelect    = document.getElementById('country-select');
const searchBtn        = document.getElementById('search-btn');
const inputError       = document.getElementById('input-error');

const loadingSection   = document.getElementById('loading-section');
const errorSection     = document.getElementById('error-section');
const errorMessage     = document.getElementById('error-message');
const retryBtn         = document.getElementById('retry-btn');
const resultsSection   = document.getElementById('results-section');

const locationName     = document.getElementById('location-name');
const locationMeta     = document.getElementById('location-meta');
const currentIcon      = document.getElementById('current-icon');
const currentTemp      = document.getElementById('current-temp');
const currentFeels     = document.getElementById('current-feels');
const currentCondition = document.getElementById('current-condition');
const currentHumidity  = document.getElementById('current-humidity');
const currentWind      = document.getElementById('current-wind');
const currentVisibility= document.getElementById('current-visibility');
const forecastGrid     = document.getElementById('forecast-grid');

const btnF = document.getElementById('btn-f');
const btnC = document.getElementById('btn-c');

// ============================================================
// App State
// ============================================================
let currentUnits = 'imperial'; // 'imperial' | 'metric'
let lastZip      = '';
let lastCountry  = 'US';

// ============================================================
// API helpers
// ============================================================

/**
 * Convert a ZIP code to {lat, lon, city, country} using the
 * OpenWeatherMap Geocoding API.
 */
async function geocodeZip(zip, country) {
  const url = `https://api.openweathermap.org/geo/1.0/zip?zip=${encodeURIComponent(zip)},${encodeURIComponent(country)}&appid=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) throw new UserError(`ZIP code "${zip}" not found for country "${country}". Double-check the code and country.`);
    if (res.status === 401) throw new UserError('Invalid API key. Please check your OpenWeatherMap API key in app.js.');
    throw new UserError(`Geocoding request failed (HTTP ${res.status}). Please try again.`);
  }
  const data = await res.json();
  if (!data || !data.lat) throw new UserError(`No location found for ZIP "${zip}" in "${country}".`);
  return { lat: data.lat, lon: data.lon, city: data.name, country: data.country };
}

/**
 * Fetch current weather for lat/lon.
 */
async function fetchCurrentWeather(lat, lon, units) {
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=${units}&appid=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 401) throw new UserError('Invalid API key. Please check your OpenWeatherMap API key in app.js.');
    throw new UserError(`Current weather request failed (HTTP ${res.status}).`);
  }
  return res.json();
}

/**
 * Fetch 5-day / 3-hour forecast for lat/lon.
 */
async function fetchForecast(lat, lon, units) {
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&units=${units}&cnt=40&appid=${API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 401) throw new UserError('Invalid API key. Please check your OpenWeatherMap API key in app.js.');
    throw new UserError(`Forecast request failed (HTTP ${res.status}).`);
  }
  return res.json();
}

// ============================================================
// Data Processing
// ============================================================

/**
 * Group 3-hour forecast slots by calendar date.
 * Returns an array of daily summaries:
 * { dateStr, dayLabel, icon, condition, high, low, humidity, wind, pop }
 */
function groupForecastByDay(forecastList, units) {
  const days = {};

  forecastList.forEach(slot => {
    // slot.dt is a Unix timestamp (seconds)
    const date = new Date(slot.dt * 1000);
    const dateStr = date.toLocaleDateString('en-CA'); // YYYY-MM-DD, locale-independent

    if (!days[dateStr]) {
      days[dateStr] = {
        dateStr,
        date,
        temps: [],
        conditions: {},
        icons: {},
        humidities: [],
        winds: [],
        pops: [],
      };
    }

    const d = days[dateStr];
    d.temps.push(slot.main.temp);
    d.humidities.push(slot.main.humidity);
    d.winds.push(slot.wind.speed);
    d.pops.push(slot.pop || 0);

    const cond = slot.weather[0].description;
    const icon = slot.weather[0].icon;
    // Track frequency of each condition/icon to pick the most common
    d.conditions[cond] = (d.conditions[cond] || 0) + 1;
    d.icons[icon]      = (d.icons[icon]      || 0) + 1;
  });

  return Object.values(days)
    .sort((a, b) => a.dateStr.localeCompare(b.dateStr))
    .map(d => {
      const mostCommonCondition = Object.entries(d.conditions).sort((a, b) => b[1] - a[1])[0][0];
      const mostCommonIcon      = Object.entries(d.icons).sort((a, b) => b[1] - a[1])[0][0];
      const avgPop              = d.pops.reduce((s, v) => s + v, 0) / d.pops.length;
      const avgHumidity         = Math.round(d.humidities.reduce((s, v) => s + v, 0) / d.humidities.length);
      const avgWind             = d.winds.reduce((s, v) => s + v, 0) / d.winds.length;

      return {
        dateStr:   d.dateStr,
        date:      d.date,
        dayLabel:  formatDayLabel(d.date),
        icon:      mostCommonIcon,
        condition: capitalize(mostCommonCondition),
        high:      Math.round(Math.max(...d.temps)),
        low:       Math.round(Math.min(...d.temps)),
        humidity:  avgHumidity,
        wind:      avgWind,
        pop:       Math.round(avgPop * 100),
      };
    });
}

// ============================================================
// Rendering
// ============================================================

function renderCurrentWeather(data, units) {
  const unitSym     = units === 'imperial' ? '°F' : '°C';
  const windUnit    = units === 'imperial' ? 'mph' : 'm/s';
  const visKm       = (data.visibility / 1000).toFixed(1);
  const visMi       = (data.visibility / 1609.34).toFixed(1);
  const visLabel    = units === 'imperial' ? `${visMi} mi` : `${visKm} km`;

  currentIcon.src     = iconUrl(data.weather[0].icon, '2x');
  currentIcon.alt     = data.weather[0].description;
  currentTemp.textContent  = `${Math.round(data.main.temp)}${unitSym}`;
  currentFeels.textContent = `Feels like ${Math.round(data.main.feels_like)}${unitSym}`;
  currentCondition.textContent = capitalize(data.weather[0].description);
  currentHumidity.textContent  = `${data.main.humidity}%`;
  currentWind.textContent      = `${msToUnit(data.wind.speed, units)} ${windUnit}`;
  currentVisibility.textContent = visLabel;
}

function renderForecastGrid(days, units, todayStr) {
  const unitSym  = units === 'imperial' ? '°F' : '°C';
  const windUnit = units === 'imperial' ? 'mph' : 'm/s';

  forecastGrid.innerHTML = days.map(day => {
    const isToday = day.dateStr === todayStr;
    return `
      <div class="forecast-card${isToday ? ' today' : ''}" role="article" aria-label="${day.dayLabel} forecast">
        <div class="forecast-day">${isToday ? 'Today' : day.dayLabel}</div>
        <img
          class="forecast-icon"
          src="${iconUrl(day.icon, '2x')}"
          alt="${day.condition}"
          loading="lazy"
        />
        <div class="forecast-condition">${day.condition}</div>
        <div class="forecast-temps">
          <span class="temp-high">${day.high}${unitSym}</span>
          <span class="temp-low">${day.low}${unitSym}</span>
        </div>
        <div class="forecast-detail-row">
          <span class="forecast-detail-tag" title="Precipitation probability">&#128167; ${day.pop}%</span>
          <span class="forecast-detail-tag" title="Average wind">${msToUnit(day.wind, units)} ${windUnit}</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderLocation(geo) {
  locationName.textContent = `${geo.city}, ${geo.country}`;
  locationMeta.textContent = `Lat ${geo.lat.toFixed(2)}, Lon ${geo.lon.toFixed(2)}`;
}

// ============================================================
// Main Fetch & Display Flow
// ============================================================

async function loadWeather(zip, country, units) {
  setLoading(true);
  hideResults();
  hideError();
  clearInputError();

  try {
    const geo = await geocodeZip(zip, country);

    // Run both API calls in parallel for speed
    const [currentData, forecastData] = await Promise.all([
      fetchCurrentWeather(geo.lat, geo.lon, units),
      fetchForecast(geo.lat, geo.lon, units),
    ]);

    const todayStr = todayDateStr();
    const days     = groupForecastByDay(forecastData.list, units);

    renderLocation(geo);
    renderCurrentWeather(currentData, units);
    renderForecastGrid(days, units, todayStr);

    setLoading(false);
    showResults();
  } catch (err) {
    setLoading(false);
    const msg = err instanceof UserError ? err.message : 'An unexpected error occurred. Please try again.';
    showError(msg);
    // Log non-user errors to console for debugging
    if (!(err instanceof UserError)) console.error(err);
  }
}

// ============================================================
// Units Toggle
// ============================================================

function switchUnits(newUnits) {
  if (newUnits === currentUnits) return;
  currentUnits = newUnits;

  btnF.classList.toggle('active', newUnits === 'imperial');
  btnC.classList.toggle('active', newUnits === 'metric');

  if (lastZip) loadWeather(lastZip, lastCountry, currentUnits);
}

// ============================================================
// UI State Helpers
// ============================================================

function setLoading(on) {
  loadingSection.classList.toggle('hidden', !on);
  searchBtn.disabled = on;
}

function showResults()  { resultsSection.classList.remove('hidden'); }
function hideResults()  { resultsSection.classList.add('hidden'); }
function showError(msg) { errorMessage.textContent = msg; errorSection.classList.remove('hidden'); }
function hideError()    { errorSection.classList.add('hidden'); }
function clearInputError() { inputError.textContent = ''; }

// ============================================================
// Validation
// ============================================================

/**
 * Basic ZIP code format validation.
 * Accepts 5-digit US, alphanumeric formats (CA, UK, etc.).
 */
function validateZip(zip) {
  const trimmed = zip.trim();
  if (!trimmed) return 'Please enter a ZIP code.';
  if (!/^[A-Z0-9][A-Z0-9\s\-]{1,9}$/i.test(trimmed)) return 'Invalid ZIP code format.';
  return null;
}

// ============================================================
// Event Listeners
// ============================================================

searchForm.addEventListener('submit', e => {
  e.preventDefault();
  const zip     = zipInput.value.trim();
  const country = countrySelect.value;
  const err     = validateZip(zip);
  if (err) {
    inputError.textContent = err;
    zipInput.focus();
    return;
  }
  lastZip     = zip;
  lastCountry = country;
  loadWeather(zip, country, currentUnits);
});

retryBtn.addEventListener('click', () => {
  hideError();
  if (lastZip) loadWeather(lastZip, lastCountry, currentUnits);
});

btnF.addEventListener('click', () => switchUnits('imperial'));
btnC.addEventListener('click', () => switchUnits('metric'));

// Allow pressing Enter in ZIP field naturally (form submit handles it)
zipInput.addEventListener('input', clearInputError);

// ============================================================
// Utility Functions
// ============================================================

/** Format a Date into a short weekday label: "Mon", "Tue", etc. */
function formatDayLabel(date) {
  return date.toLocaleDateString('en-US', { weekday: 'short' });
}

/** Today's date string in YYYY-MM-DD (same format as groupForecastByDay). */
function todayDateStr() {
  return new Date().toLocaleDateString('en-CA');
}

/** OpenWeatherMap icon URL. size: '1x' | '2x' | '4x' */
function iconUrl(iconCode, size = '2x') {
  return `https://openweathermap.org/img/wn/${iconCode}@${size}.png`;
}

/** Convert m/s to mph if needed, or round m/s for metric. */
function msToUnit(speed, units) {
  if (units === 'imperial') {
    // OWM already returns mph for imperial, just round it
    return Math.round(speed);
  }
  return Math.round(speed);
}

/** Capitalize the first letter of each word. */
function capitalize(str) {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

// ============================================================
// Custom Error class for user-facing messages
// ============================================================
class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

// ============================================================
// Init — check API key placeholder on load
// ============================================================
(function init() {
  if (API_KEY === 'YOUR_OPENWEATHERMAP_API_KEY') {
    showError(
      'No API key configured. Open app.js and replace YOUR_OPENWEATHERMAP_API_KEY ' +
      'with your free key from openweathermap.org.'
    );
  }
})();
