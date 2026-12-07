// ===========================
// SeriesBox — Programmatic Log/Edit Modal
// ===========================

import { addDiaryEntry, updateDiaryEntry, setRating, isSeriesLiked, likeSeries, unlikeSeries } from '../api/supabase.js'
import { createStarRating, escapeHTML } from '../utils/helpers.js'
import { toast } from './toast.js'

const monthFormat = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' })
const viewingDateFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
})

export async function showLogModal({ userId, tmdbId, seriesName, posterPath, entry = null, onSave }) {
  const isEdit = !!entry
  let savedEntryId = entry?.id

  // Check initial like status
  let initialLiked = entry ? !!entry.is_liked : false
  try {
    const isLikedInDb = await isSeriesLiked(userId, tmdbId)
    if (isLikedInDb) initialLiked = true
  } catch {
    // ignore error
  }

  const dialog = document.createElement('dialog')
  dialog.className = 'modal log-dialog'
  dialog.setAttribute('aria-labelledby', 'log-title')

  // Pre-fill values
  const now = new Date()
  const watchedDate = entry
    ? entry.watched_date.slice(0, 7)
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const rating = entry ? Number(entry.rating || 0) : 0
  const review = entry ? entry.review || '' : ''
  const isRewatch = entry ? !!entry.is_rewatch : false
  const containsSpoilers = entry ? !!entry.contains_spoilers : false

  dialog.innerHTML = `
    <form>
      <div class="modal-header">
        <div>
          <h2 class="modal-title" id="log-title">${isEdit ? 'Modifier le visionnage' : 'Noter un visionnage'}</h2>
          <p class="log-series-name">${escapeHTML(seriesName)}</p>
        </div>
        <button type="button" class="modal-close" id="log-modal-close-btn" aria-label="Fermer">✕</button>
      </div>
      <div class="modal-body">
        <div class="log-rating">
          <span class="form-label" id="log-rating-label">Note</span>
          <div id="log-rating-stars" role="slider" tabindex="0" aria-labelledby="log-rating-label"
            aria-valuemin="0" aria-valuemax="5"></div>
        </div>
        <div class="log-field">
          <span class="form-label" id="log-date-label">Mois de visionnage</span>
          <details class="log-month-picker">
            <summary class="form-input" aria-labelledby="log-date-label log-month-value">
              <span id="log-month-value"></span>
            </summary>
            <div class="log-month-panel">
              <div class="log-month-nav">
                <button type="button" class="btn btn-ghost" data-year-step="-1" aria-label="Année précédente">‹</button>
                <strong id="log-month-year" aria-live="polite"></strong>
                <button type="button" class="btn btn-ghost" data-year-step="1" aria-label="Année suivante">›</button>
              </div>
              <div class="log-month-grid">
                ${Array.from({ length: 12 }, (_, index) => `<button type="button" data-month="${index + 1}">${monthFormat.format(new Date(Date.UTC(2020, index, 1)))}</button>`).join('')}
              </div>
              <button type="button" class="btn btn-ghost" id="log-month-today">Ce mois-ci</button>
            </div>
          </details>
        </div>
        <div class="log-options">
          <label class="form-checkbox">
            <input type="checkbox" id="log-rewatch" ${isRewatch ? 'checked' : ''} />
            Déjà vue
          </label>
          <label class="form-checkbox">
            <input type="checkbox" id="log-like" ${initialLiked ? 'checked' : ''} />
            J’aime cette série
          </label>
        </div>
        <div class="log-field">
          <label class="form-label" for="log-review">Critique <span>facultative</span></label>
          <textarea class="form-input" id="log-review" rows="3" placeholder="Qu’en avez-vous pensé ?"></textarea>
          <label class="form-checkbox">
            <input type="checkbox" id="log-spoilers" ${containsSpoilers ? 'checked' : ''} />
            Contient des spoilers
          </label>
        </div>
        <p class="log-error" role="alert"></p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" id="log-cancel-btn">Annuler</button>
        <button type="submit" class="btn btn-primary" id="log-save-btn">Enregistrer</button>
      </div>
    </form>
  `

  const form = dialog.querySelector('form')
  const saveButton = dialog.querySelector('#log-save-btn')
  const stars = dialog.querySelector('#log-rating-stars')
  const reviewField = dialog.querySelector('#log-review')
  const errorMessage = dialog.querySelector('.log-error')
  const monthPicker = dialog.querySelector('.log-month-picker')
  const monthSummary = monthPicker.querySelector('summary')
  const monthButtons = monthPicker.querySelectorAll('[data-month]')
  let selectedMonth = watchedDate
  let [pickerYear] = watchedDate.split('-').map(Number)

  function monthValue(year, month) {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
  }

  function updateMonthPicker() {
    dialog.querySelector('#log-month-value').textContent = viewingDateFormat.format(
      new Date(`${selectedMonth}-01T00:00:00Z`)
    )
    dialog.querySelector('#log-month-year').textContent = pickerYear
    for (const button of monthButtons) {
      button.setAttribute('aria-pressed', String(monthValue(pickerYear, button.dataset.month) === selectedMonth))
    }
    monthPicker.querySelector('[data-year-step="-1"]').disabled = pickerYear <= 1
    monthPicker.querySelector('[data-year-step="1"]').disabled = pickerYear >= 9999
  }

  function chooseMonth(year, month) {
    selectedMonth = monthValue(year, month)
    pickerYear = year
    updateMonthPicker()
    monthPicker.open = false
    monthSummary.focus()
  }

  monthPicker.addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (!button) return
    if (button.dataset.yearStep) {
      pickerYear += Number(button.dataset.yearStep)
      updateMonthPicker()
    } else if (button.dataset.month) {
      chooseMonth(pickerYear, button.dataset.month)
    } else {
      chooseMonth(now.getFullYear(), now.getMonth() + 1)
    }
  })
  monthPicker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && monthPicker.open) {
      event.preventDefault()
      monthPicker.open = false
      monthSummary.focus()
    }
  })
  updateMonthPicker()
  reviewField.value = review
  let currentRating = rating
  const setRatingValue = (value) => {
    currentRating = value
    stars.setAttribute('aria-valuenow', String(value))
    stars.setAttribute('aria-valuetext', value ? `${value.toLocaleString('fr-FR')} sur 5` : 'Sans note')
  }
  const updateStars = createStarRating(stars, rating, setRatingValue)
  setRatingValue(rating)
  stars.addEventListener('keydown', (event) => {
    const changes = { ArrowLeft: -0.5, ArrowDown: -0.5, ArrowRight: 0.5, ArrowUp: 0.5 }
    let value
    if (event.key === 'Home') value = 0
    else if (event.key === 'End') value = 5
    else if (Object.hasOwn(changes, event.key)) {
      value = Math.max(0, Math.min(5, currentRating + changes[event.key]))
    } else return
    event.preventDefault()
    updateStars(value)
    setRatingValue(value)
  })
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  document.body.appendChild(dialog)
  dialog.showModal()

  // Handle Save
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const btn = saveButton
    if (btn.disabled) return
    btn.disabled = true
    btn.textContent = 'Enregistrement…'
    errorMessage.textContent = ''

    const isLiked = dialog.querySelector('#log-like').checked
    const data = {
      user_id: userId,
      tmdb_id: tmdbId,
      series_name: seriesName,
      poster_path: posterPath,
      watched_date: selectedMonth + '-01',
      rating: currentRating || null,
      review: reviewField.value.trim() || null,
      is_rewatch: dialog.querySelector('#log-rewatch').checked,
      contains_spoilers: dialog.querySelector('#log-spoilers').checked,
      is_liked: isLiked
    }

    try {
      if (savedEntryId != null) {
        // Update diary entry
        await updateDiaryEntry(savedEntryId, {
          watched_date: data.watched_date,
          rating: data.rating,
          review: data.review,
          is_rewatch: data.is_rewatch,
          contains_spoilers: data.contains_spoilers,
          is_liked: data.is_liked
        })
      } else {
        // Create new diary entry
        const savedEntry = await addDiaryEntry(data)
        savedEntryId = savedEntry.id
      }

      // Sync like state in likes table
      if (isLiked) {
        await likeSeries(userId, { id: tmdbId, name: seriesName, poster_path: posterPath })
      } else {
        await unlikeSeries(userId, tmdbId)
      }

      // Upsert global rating for the series
      if (currentRating) {
        await setRating(userId, tmdbId, currentRating)
      }

      toast.success(isEdit ? 'Visionnage modifié !' : 'Visionnage enregistré !')
      dialog.close()
      if (onSave) onSave()
    } catch (err) {
      errorMessage.textContent = savedEntryId != null && !isEdit
        ? 'Visionnage enregistré. Réessayez pour synchroniser la note et le favori.'
        : 'Impossible de terminer l’enregistrement. Réessayez.'
      console.error('Log save error:', err)
      btn.disabled = false
      btn.textContent = 'Enregistrer'
    }
  })

  const cancel = () => {
    if (!saveButton.disabled) dialog.close()
  }
  dialog.querySelector('#log-cancel-btn').addEventListener('click', cancel)
  dialog.querySelector('#log-modal-close-btn').addEventListener('click', cancel)
  dialog.addEventListener('cancel', (event) => {
    if (saveButton.disabled) event.preventDefault()
  })
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) cancel()
  })
}
