import React, { useMemo } from 'react';
import { buildQrSvgData } from '../../utils/qrCodeSvg.js';
import { formatAppDate } from '../../utils/dateFormatter.js';

/**
 * Editorial Magazine-Grade Print / PDF Masthead (TravelBuff v8.3.0 — C2).
 * Hidden on screen (`display: none`), revealed exclusively inside `@media print`.
 * Renders an offline zero-dependency vector SVG QR code when a public share URL is active.
 */
export default function TripPrintMasthead({
  title = 'Travel Itinerary',
  description = '',
  startDate = null,
  endDate = null,
  lengthDays = 1,
  destinations = [],
  travelers = [],
  stopsCount = 0,
  plannedKm = 0,
  bookingsCount = 0,
  publicShareUrl = null,
  isPublicView = false
}) {
  const qrData = useMemo(() => {
    if (!publicShareUrl || typeof publicShareUrl !== 'string') return null;
    return buildQrSvgData(publicShareUrl.trim(), 2);
  }, [publicShareUrl]);

  const dateLine = useMemo(() => {
    const dayLabel = `${lengthDays} ${lengthDays === 1 ? 'Day' : 'Days'}`;
    if (startDate && endDate && endDate !== startDate) {
      return `${formatAppDate(startDate)} – ${formatAppDate(endDate)} · ${dayLabel}`;
    }
    if (startDate) {
      return `${formatAppDate(startDate)} · ${dayLabel}`;
    }
    return dayLabel;
  }, [startDate, endDate, lengthDays]);

  const generatedDate = useMemo(() => {
    try {
      return formatAppDate(new Date().toISOString().slice(0, 10));
    } catch (_) {
      return '';
    }
  }, []);

  return (
    <header className="tb-print-only-masthead" aria-label="Printable trip summary">
      <div className="tb-print-masthead-top">
        <div className="tb-print-masthead-copy">
          <div className="tb-print-masthead-eyebrow">
            <span>TRAVELBUFF · TRAVEL DOSSIER</span>
            {generatedDate && <span>Prepared {generatedDate}</span>}
          </div>
          <h1 className="tb-print-masthead-title">{title}</h1>
          <div className="tb-print-masthead-meta">
            <span>{dateLine}</span>
            {destinations.length > 0 && (
              <span>{destinations.join(' → ')}</span>
            )}
          </div>
          {!isPublicView && travelers.length > 0 && (
            <div className="tb-print-masthead-travelers">
              Travelers: <strong>{travelers.join(', ')}</strong>
            </div>
          )}
          {description && (
            <p className="tb-print-masthead-desc">{description}</p>
          )}
        </div>

        {qrData && (
          <div className="tb-print-masthead-qr">
            <svg
              viewBox={qrData.viewBox}
              width="78"
              height="78"
              shapeRendering="crispEdges"
              role="img"
              aria-label="QR code to live shared itinerary"
            >
              <rect width={qrData.viewBoxSize} height={qrData.viewBoxSize} fill="#ffffff" />
              <path d={qrData.pathD} fill="#0f172a" />
            </svg>
            <span className="tb-print-qr-caption">Scan for live view</span>
          </div>
        )}
      </div>

      <div className="tb-print-masthead-stats">
        <div className="tb-print-stat">
          <span>Duration</span>
          <strong>{lengthDays} {lengthDays === 1 ? 'Day' : 'Days'}</strong>
        </div>
        <div className="tb-print-stat">
          <span>Scheduled Stops</span>
          <strong>{stopsCount}</strong>
        </div>
        {plannedKm > 0 && (
          <div className="tb-print-stat">
            <span>Planned Route</span>
            <strong>{Math.round(plannedKm * 10) / 10} km</strong>
          </div>
        )}
        {bookingsCount > 0 && (
          <div className="tb-print-stat">
            <span>Bookings</span>
            <strong>{bookingsCount}</strong>
          </div>
        )}
      </div>
    </header>
  );
}
