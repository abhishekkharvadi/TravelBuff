/**
 * Date and Time formatting utility for TravelBuff.
 * Reads preferences from user config / localStorage and formats dates/times consistently across the app.
 */

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const DATE_FORMAT_OPTIONS = [
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-11-10)', example: '2026-11-10' },
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (e.g. 10/11/2026)', example: '10/11/2026' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY (e.g. 11/10/2026)', example: '11/10/2026' },
  { value: 'D MMM YYYY', label: 'D MMM YYYY (e.g. 10 Nov 2026)', example: '10 Nov 2026' },
  { value: 'MMM D, YYYY', label: 'MMM D, YYYY (e.g. Nov 10, 2026)', example: 'Nov 10, 2026' }
];

export const TIME_FORMAT_OPTIONS = [
  { value: '24h', label: '24-hour (e.g. 14:35)', example: '14:35' },
  { value: '12h', label: '12-hour (e.g. 2:35 PM)', example: '2:35 PM' }
];

export function getSavedDateFormat() {
  if (typeof window === 'undefined') return 'YYYY-MM-DD';
  return localStorage.getItem('tb_date_format') || 'YYYY-MM-DD';
}

export function getSavedTimeFormat() {
  if (typeof window === 'undefined') return '24h';
  return localStorage.getItem('tb_time_format') || '24h';
}

export function setAppDateFormat(format) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('tb_date_format', format);
    window.dispatchEvent(new CustomEvent('tb:date-format-changed', {
      detail: { dateFormat: format, timeFormat: getSavedTimeFormat() }
    }));
  }
}

export function setAppTimeFormat(timeFormat) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('tb_time_format', timeFormat);
    window.dispatchEvent(new CustomEvent('tb:date-format-changed', {
      detail: { dateFormat: getSavedDateFormat(), timeFormat }
    }));
  }
}

export function onDateFormatChange(callback) {
  if (typeof window === 'undefined') return () => {};
  const handler = (e) => {
    callback(getSavedDateFormat(), getSavedTimeFormat(), e?.detail);
  };
  window.addEventListener('tb:date-format-changed', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('tb:date-format-changed', handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Parses any valid date input (Date object, ISO string, timestamp number in ms or s).
 */
export function parseDateInput(input) {
  if (!input) return null;
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number') {
    // Treat as seconds if less than year 2100 in seconds
    const ms = input < 4102444800 ? input * 1000 : input;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof input === 'string') {
    // If it's a numeric string timestamp
    if (/^\d+$/.test(input.trim())) {
      const num = parseInt(input.trim(), 10);
      const ms = num < 4102444800 ? num * 1000 : num;
      const d = new Date(ms);
      return isNaN(d.getTime()) ? null : d;
    }
    // Clean ISO or date string
    const d = new Date(input);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Formats a date according to the selected format pattern.
 */
export function formatAppDate(input, formatOverride = null) {
  const d = parseDateInput(input);
  if (!d) return '';

  const format = formatOverride || getSavedDateFormat();
  const year = d.getFullYear();
  const monthNum = d.getMonth() + 1;
  const monthPad = String(monthNum).padStart(2, '0');
  const dayNum = d.getDate();
  const dayPad = String(dayNum).padStart(2, '0');
  const monthNameShort = MONTH_NAMES_SHORT[d.getMonth()] || '';

  switch (format) {
    case 'DD/MM/YYYY':
      return `${dayPad}/${monthPad}/${year}`;
    case 'MM/DD/YYYY':
      return `${monthPad}/${dayPad}/${year}`;
    case 'D MMM YYYY':
      return `${dayNum} ${monthNameShort} ${year}`;
    case 'MMM D, YYYY':
      return `${monthNameShort} ${dayNum}, ${year}`;
    case 'YYYY-MM-DD':
    default:
      return `${year}-${monthPad}-${dayPad}`;
  }
}

/**
 * Formats a time according to the selected 12h or 24h pattern.
 */
export function formatAppTime(input, timeFormatOverride = null, showSeconds = false) {
  const d = parseDateInput(input);
  if (!d) return '';

  const timeFormat = timeFormatOverride || getSavedTimeFormat();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const seconds = String(d.getSeconds()).padStart(2, '0');

  if (timeFormat === '12h') {
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    if (hours === 0) hours = 12;
    const timeStr = `${hours}:${minutes}${showSeconds ? `:${seconds}` : ''} ${ampm}`;
    return timeStr;
  }

  // Default: 24h
  const hoursPad = String(hours).padStart(2, '0');
  return `${hoursPad}:${minutes}${showSeconds ? `:${seconds}` : ''}`;
}

/**
 * Formats both Date and Time together.
 */
export function formatAppDateTime(input, dateFormatOverride = null, timeFormatOverride = null, showSeconds = false) {
  const d = parseDateInput(input);
  if (!d) return '';

  const datePart = formatAppDate(d, dateFormatOverride);
  const timePart = formatAppTime(d, timeFormatOverride, showSeconds);
  return `${datePart} ${timePart}`;
}
