// commands/utility/weather.js — Open-Meteo geocoding + forecast (free, no key).
// Fixes: country always carried from geocoder; local time taken from the
// location's own timezone (current.time is already local wall-clock, never
// re-shifted by the server TZ); no stale cache labelled as "now" — the
// observation time from the API is shown as-is.
import { fetchJson, reply } from '../../lib/publicNet.js';

const WMO = {
  0: ['☀️', 'Clear sky'], 1: ['🌤️', 'Mainly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Overcast'],
  45: ['🌫️', 'Fog'], 48: ['🌫️', 'Rime fog'], 51: ['🌦️', 'Light drizzle'], 53: ['🌦️', 'Drizzle'],
  55: ['🌦️', 'Dense drizzle'], 56: ['🌦️', 'Freezing drizzle'], 57: ['🌦️', 'Freezing drizzle'],
  61: ['🌧️', 'Light rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'], 66: ['🌧️', 'Freezing rain'],
  67: ['🌧️', 'Freezing rain'], 71: ['❄️', 'Light snow'], 73: ['❄️', 'Snow'], 75: ['❄️', 'Heavy snow'],
  77: ['❄️', 'Snow grains'], 80: ['🌦️', 'Light showers'], 81: ['🌦️', 'Showers'], 82: ['🌧️', 'Violent showers'],
  85: ['❄️', 'Snow showers'], 86: ['❄️', 'Snow showers'], 95: ['⛈️', 'Thunderstorm'],
  96: ['⛈️', 'Thunderstorm with hail'], 99: ['⛈️', 'Thunderstorm with hail'],
};
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const hhmm = (iso) => (typeof iso === 'string' && iso.includes('T') ? iso.split('T')[1].slice(0, 5) : null);

export async function getWeather(place) {
  const geo = await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en&format=json`, {}, 12000);
  const loc = geo?.results?.[0];
  if (!loc || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) return null;
  const wx = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,cloud_cover` +
    `&daily=sunrise,sunset&forecast_days=1&timezone=auto`, {}, 12000);
  if (!wx?.current || !Number.isFinite(wx.current.temperature_2m)) throw new Error('Bad weather payload');
  return { loc, wx };
}

export default {
  name: 'weather', alias: ['wthr'], aliases: ['wthr'],
  description: 'Get accurate weather information for any location worldwide',
  category: 'utility', usage: 'weather <city> (defaults to Nairobi)',
  async execute(sock, m, args, from) {
    const place = (args || []).join(' ').trim() || 'Nairobi';
    try {
      const found = await getWeather(place);
      if (!found) return reply(sock, m, from, `❌ Location "${place}" not found. Try "weather Nairobi" or add a country, e.g. "weather Paris, France".`);
      const { loc, wx } = found;
      const c = wx.current;
      const [emoji, label] = WMO[c.weather_code] || ['🌤️', 'Unknown conditions'];
      const where = [loc.name, loc.admin1 && loc.admin1 !== loc.name ? loc.admin1 : null, loc.country].filter(Boolean).join(', ');
      const tz = wx.timezone || loc.timezone || 'local time';
      const observed = hhmm(c.time);
      const lines = [
        `🌤️ *WEATHER REPORT*`,
        `📍 *Location:* ${where}`,
        observed && `⏰ *Observed:* ${observed} (${tz})`,
        ``,
        `${emoji} *${label}*`,
        `• Temperature: ${c.temperature_2m}°C${Number.isFinite(c.apparent_temperature) ? ` (feels like ${c.apparent_temperature}°C)` : ''}`,
        Number.isFinite(c.relative_humidity_2m) && `• Humidity: ${c.relative_humidity_2m}% 💧`,
        Number.isFinite(c.wind_speed_10m) && `• Wind: ${c.wind_speed_10m} km/h 💨${Number.isFinite(c.wind_direction_10m) ? ` ${DIRS[Math.round(c.wind_direction_10m / 22.5) % 16]}` : ''}`,
        Number.isFinite(c.cloud_cover) && `• Cloudiness: ${c.cloud_cover}% ☁️`,
        Number.isFinite(c.pressure_msl) && `• Pressure: ${Math.round(c.pressure_msl)} hPa 📊`,
        hhmm(wx.daily?.sunrise?.[0]) && hhmm(wx.daily?.sunset?.[0]) &&
          `• Sunrise: ${hhmm(wx.daily.sunrise[0])} 🌅 · Sunset: ${hhmm(wx.daily.sunset[0])} 🌇`,
        ``,
        `📡 *Source:* Open-Meteo`,
      ].filter((l) => l !== false && l !== null && l !== undefined);
      await reply(sock, m, from, lines.join('\n'));
    } catch (err) {
      console.error('[WEATHER]', err?.message);
      await reply(sock, m, from, '❌ Weather is unavailable right now. Please try again later.');
    }
  },
};
