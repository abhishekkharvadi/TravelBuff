import React, { useMemo, useState } from 'react';
import { Edit, FileText, Plus, Ticket, Trash2 } from 'lucide-react';
import { formatAppDate } from '../../utils/dateFormatter.js';
import { getReservationTypeMeta, safeParseDetails } from './tripViewUtils.js';

/**
 * Tab 3: Trip Reservations Board.
 * Includes category filter pills, safe JSON details parsing, associated date & cost display,
 * clean empty state (no empty table header row), and container-query responsive card fallback.
 */
export default function TripReservationsTab({
  selectedTrip,
  reservations = [],
  expenses = [],
  itineraryDays = [],
  baseCurrency = 'USD',
  tripModeActive = false,
  isReadOnlyTrip = false,
  showMainTravelForm = false,
  setShowMainTravelForm,
  editingReservationId,
  setEditingReservationId,
  mainResType,
  setMainResType,
  mainResTitle,
  setMainResTitle,
  mainResDetails,
  setMainResDetails,
  mainResCost,
  setMainResCost,
  mainResDate,
  setMainResDate,
  setMainResFile,
  onSubmitReservation,
  onStartEditReservation,
  onDeleteReservation,
  onToggleReservationDone,
  onViewAttachment
}) {
  const [filterGroup, setFilterGroup] = useState('all'); // 'all' | 'transport' | 'stay' | 'activity'

  const tripReservations = useMemo(() => {
    return (reservations || []).filter(r => {
      if (!selectedTrip || String(r.trip_id) !== String(selectedTrip.id)) return false;
      if (tripModeActive && r.completed === 1) return false;
      return true;
    }).map(res => {
      const details = safeParseDetails(res.details);
      const meta = getReservationTypeMeta(res.type);
      const linkedExp = (expenses || []).find(e => String(e.reservation_id) === String(res.id));
      return {
        ...res,
        parsedDetails: details,
        meta,
        linkedCost: linkedExp ? `${linkedExp.amount} ${linkedExp.currency || baseCurrency}` : ''
      };
    });
  }, [reservations, expenses, selectedTrip, tripModeActive, baseCurrency]);

  const filteredReservations = useMemo(() => {
    if (filterGroup === 'all') return tripReservations;
    return tripReservations.filter(r => r.meta.group === filterGroup);
  }, [tripReservations, filterGroup]);

  const groupCounts = useMemo(() => ({
    all: tripReservations.length,
    transport: tripReservations.filter(r => r.meta.group === 'transport').length,
    stay: tripReservations.filter(r => r.meta.group === 'stay').length,
    activity: tripReservations.filter(r => r.meta.group === 'activity').length
  }), [tripReservations]);

  const openNewForm = () => {
    setShowMainTravelForm(!showMainTravelForm);
    setMainResTitle('');
    setMainResDetails('');
    setMainResCost('');
    setMainResDate('');
    setMainResFile(null);
    setEditingReservationId(null);
  };

  return (
    <div className="trip-tab-panel-inner">
      <div
        id="trip-section-reservations"
        className="trip-reservations-container"
        style={{
          background: 'var(--bg-surface-elevated)',
          padding: '22px',
          borderRadius: '14px',
          border: '1px solid var(--border-glass)'
        }}
      >
        {/* Header + Filter Pills */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <Ticket size={18} style={{ color: '#10b981' }} aria-hidden="true" />
              Trip Reservations
            </h3>
            {tripReservations.length > 0 && (
              <div className="no-print" style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `All (${groupCounts.all})` },
                  { id: 'transport', label: `✈️ Transport (${groupCounts.transport})` },
                  { id: 'stay', label: `🏨 Stays (${groupCounts.stay})` },
                  { id: 'activity', label: `🎟️ Activities (${groupCounts.activity})` }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    className="trip-day-chip"
                    onClick={() => setFilterGroup(f.id)}
                    style={filterGroup === f.id ? {
                      background: 'rgba(16, 185, 129, 0.16)',
                      borderColor: '#10b981',
                      color: '#10b981',
                      minBlockSize: '28px',
                      padding: '3px 10px',
                      fontSize: '0.73rem'
                    } : { minBlockSize: '28px', padding: '3px 10px', fontSize: '0.73rem' }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!tripModeActive && !isReadOnlyTrip && (
            <button
              type="button"
              onClick={openNewForm}
              className="btn btn-primary no-print"
              style={{ width: 'auto', padding: '6px 13px', fontSize: '0.79rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              {editingReservationId ? 'Cancel Edit' : (showMainTravelForm ? 'Cancel' : <><Plus size={14} aria-hidden="true" /> Add Reservation</>)}
            </button>
          )}
        </div>

        {/* Add / Edit Reservation Form */}
        {showMainTravelForm && (
          <form
            className="no-print"
            onSubmit={onSubmitReservation}
            style={{
              background: 'var(--bg-surface)',
              padding: '16px',
              borderRadius: '10px',
              border: '1px solid var(--border-glass)',
              marginBottom: '18px'
            }}
          >
            <div style={{ display: 'flex', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 150px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Type</label>
                <select
                  className="form-control"
                  style={{ height: '34px', padding: '4px 8px', fontSize: '0.82rem' }}
                  value={mainResType}
                  onChange={(e) => setMainResType(e.target.value)}
                >
                  <option value="Air">✈️ Air</option>
                  <option value="Bus">🚌 Bus</option>
                  <option value="Train">🚆 Train</option>
                  <option value="Ferry">⛴️ Ferry</option>
                  <option value="Car">🚗 Car / Taxi</option>
                  <option value="Stay">🏨 Stay</option>
                  <option value="Activity">🎟️ Activity</option>
                </select>
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Reservation Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Flight to Tokyo, Hotel Check-in"
                  className="form-control"
                  style={{ height: '34px', padding: '4px 10px', fontSize: '0.82rem' }}
                  value={mainResTitle}
                  onChange={(e) => setMainResTitle(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 150px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Cost ({baseCurrency})</label>
                <input
                  type="number"
                  step="any"
                  placeholder="Optional cost"
                  className="form-control"
                  style={{ height: '34px', padding: '4px 10px', fontSize: '0.82rem' }}
                  value={mainResCost}
                  onChange={(e) => setMainResCost(e.target.value)}
                />
              </div>
              <div style={{ flex: '1 1 180px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Associated Date (Optional)</label>
                <select
                  id="main-res-date-select"
                  className="form-control"
                  style={{ height: '34px', padding: '4px 8px', fontSize: '0.82rem' }}
                  value={mainResDate}
                  onChange={(e) => setMainResDate(e.target.value)}
                >
                  <option value="">No specific date</option>
                  {itineraryDays.map(day => (
                    <option key={day.date} value={day.date}>{day.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '10px' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Details / Confirmation #</label>
              <textarea
                rows="2"
                placeholder="Booking references, check-in codes, terminal info, addresses..."
                className="form-control"
                style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                value={mainResDetails}
                onChange={(e) => setMainResDetails(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Document / PDF / Ticket (Optional)</label>
              <input
                type="file"
                className="form-control"
                style={{ fontSize: '0.8rem', padding: '4px' }}
                onChange={(e) => setMainResFile(e.target.files[0])}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => { setShowMainTravelForm(false); setEditingReservationId(null); }}
                className="btn btn-secondary"
                style={{ width: 'auto', padding: '6px 12px', fontSize: '0.78rem' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: 'auto', padding: '6px 14px', fontSize: '0.78rem' }}
              >
                {editingReservationId ? 'Update Reservation' : 'Save Reservation'}
              </button>
            </div>
          </form>
        )}

        {/* Empty State (Eliminates empty table headers) */}
        {filteredReservations.length === 0 ? (
          <div style={{
            padding: '28px 20px',
            borderRadius: '10px',
            border: '1px dashed var(--border-glass)',
            background: 'rgba(255, 255, 255, 0.02)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '8px'
          }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.12)',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Ticket size={20} aria-hidden="true" />
            </div>
            <strong style={{ fontSize: '0.94rem', color: 'var(--text-primary)' }}>
              {tripReservations.length === 0 ? 'No Reservations Added Yet' : 'No Matching Reservations'}
            </strong>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '440px' }}>
              {tripReservations.length === 0
                ? 'Store flight tickets, hotel confirmations, train passes, and PDF vouchers so they are cached offline in Trip Mode.'
                : 'Try switching the category filter above to view your other bookings.'}
            </p>
            {tripReservations.length === 0 && !tripModeActive && !isReadOnlyTrip && (
              <button
                type="button"
                className="btn btn-secondary no-print"
                onClick={openNewForm}
                style={{ width: 'auto', marginTop: '6px', padding: '6px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={14} aria-hidden="true" /> Add First Reservation
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="trip-reservations-desktop-table" style={{ overflowX: 'auto' }}>
              <table className="reservations-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-glass)', textAlign: 'left' }}>
                    <th className="res-col-type" style={{ padding: '8px 10px' }}>Type</th>
                    <th className="res-col-title" style={{ padding: '8px 10px' }}>Title</th>
                    <th className="res-col-date" style={{ padding: '8px 10px' }}>Date</th>
                    <th className="res-col-details" style={{ padding: '8px 10px' }}>Details</th>
                    <th className="res-col-cost" style={{ padding: '8px 10px' }}>Cost</th>
                    <th className="no-print" style={{ padding: '8px 10px' }}>Doc</th>
                    <th className="no-print" style={{ padding: '8px 10px' }}>Done</th>
                    {!tripModeActive && !isReadOnlyTrip && <th className="no-print" style={{ padding: '8px 10px' }}>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredReservations.map(res => (
                    <tr key={res.id} className={res.completed === 1 ? 'res-row-completed' : undefined} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.08)', opacity: res.completed === 1 ? 0.65 : 1 }}>
                      <td className="res-col-type" style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                        <span className="res-type-pill" style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: `${res.meta.accent}18`,
                          color: res.meta.accent,
                          fontSize: '0.73rem',
                          fontWeight: 700
                        }}>
                          {res.meta.icon} {res.meta.label}
                        </span>
                      </td>
                      <td className="res-col-title" style={{ padding: '10px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {res.title}
                      </td>
                      <td className="res-col-date" style={{ padding: '10px', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                        {res.parsedDetails.date ? formatAppDate(res.parsedDetails.date) : '—'}
                      </td>
                      <td className="res-col-details" style={{ padding: '10px', color: 'var(--text-secondary)', maxWidth: '300px' }}>
                        {res.parsedDetails.confirmation && (
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)', marginRight: '6px' }}>
                            #{res.parsedDetails.confirmation}
                          </span>
                        )}
                        {res.parsedDetails.notes || '—'}
                      </td>
                      <td className="res-col-cost" style={{ padding: '10px', whiteSpace: 'nowrap', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {res.linkedCost || '—'}
                      </td>
                      <td className="no-print" style={{ padding: '10px' }}>
                        {res.file_path ? (
                          <button
                            type="button"
                            className="photo-action-btn"
                            onClick={() => onViewAttachment(res)}
                            title="View attached ticket / PDF"
                            aria-label={`View attachment for ${res.title}`}
                          >
                            <FileText size={13} aria-hidden="true" />
                          </button>
                        ) : '—'}
                      </td>
                      <td className="no-print" style={{ padding: '10px' }}>
                        <input
                          type="checkbox"
                          checked={res.completed === 1}
                          disabled={isReadOnlyTrip}
                          onChange={(e) => onToggleReservationDone(res, e.target.checked)}
                          style={{ accentColor: 'var(--accent-primary)', width: '16px', height: '16px', cursor: isReadOnlyTrip ? 'default' : 'pointer' }}
                          aria-label={`Mark ${res.title} as done`}
                        />
                      </td>
                      {!tripModeActive && !isReadOnlyTrip && (
                        <td className="no-print" style={{ padding: '10px' }}>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="photo-action-btn"
                              onClick={() => onStartEditReservation(res)}
                              title="Edit Reservation"
                              aria-label={`Edit ${res.title}`}
                            >
                              <Edit size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="photo-action-btn"
                              onClick={() => onDeleteReservation(res)}
                              title="Delete Reservation"
                              aria-label={`Delete ${res.title}`}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Responsive Mobile Card List (< 640px container) */}
            <div className="trip-reservations-mobile-list no-print">
              {filteredReservations.map(res => (
                <article
                  key={res.id}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-glass)',
                    borderLeft: `3px solid ${res.meta.accent}`,
                    borderRadius: '10px',
                    padding: '12px 14px',
                    opacity: res.completed === 1 ? 0.65 : 1
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: res.meta.accent }}>
                        {res.meta.icon} {res.meta.label}
                        {res.parsedDetails.date ? ` · ${formatAppDate(res.parsedDetails.date)}` : ''}
                      </span>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                        {res.title}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={res.completed === 1}
                      disabled={isReadOnlyTrip}
                      onChange={(e) => onToggleReservationDone(res, e.target.checked)}
                      style={{ accentColor: 'var(--accent-primary)', width: '18px', height: '18px' }}
                      aria-label={`Mark ${res.title} as done`}
                    />
                  </div>
                  {(res.parsedDetails.confirmation || res.parsedDetails.notes) && (
                    <p style={{ margin: '6px 0 0 0', fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                      {res.parsedDetails.confirmation ? `#${res.parsedDetails.confirmation} · ` : ''}
                      {res.parsedDetails.notes}
                    </p>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {res.linkedCost && (
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {res.linkedCost}
                        </span>
                      )}
                      {res.file_path && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onViewAttachment(res)}
                          style={{ width: 'auto', padding: '4px 9px', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <FileText size={12} aria-hidden="true" /> View Doc
                        </button>
                      )}
                    </div>
                    {!tripModeActive && !isReadOnlyTrip && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" className="photo-action-btn" onClick={() => onStartEditReservation(res)} aria-label={`Edit ${res.title}`}>
                          <Edit size={13} />
                        </button>
                        <button type="button" className="photo-action-btn" onClick={() => onDeleteReservation(res)} aria-label={`Delete ${res.title}`}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
