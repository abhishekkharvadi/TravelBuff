/**
 * Trip Note Form Validation Helper (TravelBuff v8.3.0).
 *
 * Keeps Title optional (defaults to "Trip Note" on save) while validating
 * non-empty / non-whitespace Note Details, editable trip permissions, and active trip context.
 */

export function validateTripNoteInput({
  title = '',
  content = '',
  isReadOnlyTrip = false,
  isReadOnly = false,
  hasTrip = true
} = {}) {
  if (isReadOnlyTrip || isReadOnly) {
    return {
      valid: false,
      fieldErrors: {},
      formError: 'This shared trip is view-only, so notes cannot be added or edited.'
    };
  }

  if (!hasTrip) {
    return {
      valid: false,
      fieldErrors: {},
      formError: 'No active trip is selected. Please reopen the trip and try again.'
    };
  }

  const rawTitle = title === null || title === undefined ? '' : String(title);
  const trimmedTitle = rawTitle.trim();
  const raw = content === null || content === undefined ? '' : String(content);
  const trimmedContent = raw.trim();
  const fieldErrors = {};

  if (trimmedTitle.length > 200) {
    fieldErrors.title = 'Title must be 200 characters or fewer.';
  }

  if (!trimmedContent) {
    fieldErrors.content =
      raw.length > 0
        ? 'Note details cannot be spaces only. Please enter your note text.'
        : 'Please enter note details before saving.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      fieldErrors,
      formError: ''
    };
  }

  return {
    valid: true,
    fieldErrors: {},
    formError: '',
    normalizedTitle: trimmedTitle || 'Trip Note',
    normalizedContent: trimmedContent
  };
}
