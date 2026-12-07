// ===========================
// SeriesBox — Watchlist Page
// ===========================

import { getWatchlist, removeFromWatchlist, getSession, updateWatchlistNote } from '../api/supabase.js'
import { getSeriesDetails, IMG } from '../api/tmdb.js'
import { router } from '../utils/router.js'
import { toast } from '../components/toast.js'
import { escapeHTML } from '../utils/helpers.js'

const calendarDate = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC'
})

function getReleaseGroups(seriesList, now = new Date()) {
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  const monday = new Date(today)
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7))
  const nextMonday = new Date(monday)
  nextMonday.setUTCDate(monday.getUTCDate() + 7)
  const groups = { aired: [], week: [], later: [] }

  for (const series of seriesList) {
    const last = series.last_episode_to_air
    const next = series.next_episode_to_air
    if (last?.air_date) {
      const date = new Date(last.air_date)
      if (date >= monday && date <= today) groups.aired.push({ series, episode: last, date })
    }
    if (next?.air_date) {
      const date = new Date(next.air_date)
      const alreadyAired = next.air_date === last?.air_date &&
        next.season_number === last.season_number && next.episode_number === last.episode_number
      if (date >= today && !alreadyAired) {
        const group = date < nextMonday ? groups.week : groups.later
        group.push({ series, episode: next, date })
      }
    }
  }

  groups.aired.sort((a, b) => b.date - a.date)
  groups.week.sort((a, b) => a.date - b.date)
  groups.later.sort((a, b) => a.date - b.date)
  return groups
}

function renderReleaseGroup(title, releases) {
  if (!releases.length) return ''

  return `
    <section class="calendar-release-group">
      <h2 class="section-title">${title}</h2>
      ${releases.map(({ series, episode, date }) => {
        const number = Number.isInteger(episode.season_number) && Number.isInteger(episode.episode_number)
          ? `S${String(episode.season_number).padStart(2, '0')}E${String(episode.episode_number).padStart(2, '0')}`
          : ''
        return `
          <a class="calendar-episode-card" href="#/series/${series.id}">
            ${series.poster_path ? `<img src="${IMG.poster(series.poster_path, 'w92')}" alt="" loading="lazy" />` : ''}
            <span class="calendar-episode-info">
              <strong>${escapeHTML(series.name)}</strong>
              ${episode.name ? `<span>${escapeHTML(episode.name)}</span>` : ''}
            </span>
            <span class="calendar-episode-meta">
              <time datetime="${episode.air_date}">${calendarDate.format(date)}</time>
              ${number ? `<small>${number}</small>` : ''}
            </span>
          </a>
        `
      }).join('')}
    </section>
  `
}

export async function renderWatchlist(container) {
  container.innerHTML = `<div class="page-container"><div class="page-loader"><div class="spinner"></div></div></div>`

  try {
    const session = await getSession()
    if (!session) {
      container.innerHTML = `
        <div class="page-container">
          <div class="empty-state">
            <p class="empty-state-title">Connexion requise</p>
            <p class="empty-state-text">Connectez-vous pour accéder à votre watchlist</p>
          </div>
        </div>
      `
      return
    }

    const watchlist = await getWatchlist(session.user.id)

    container.innerHTML = `
      <div class="page-container fade-in">
        <div class="section-header" style="margin-bottom: var(--space-md);">
          <h1 style="font-size:var(--font-size-2xl);font-weight:var(--font-weight-extrabold);">
            Watchlist
          </h1>
          <span style="color:var(--text-muted);font-size:var(--font-size-sm);" id="watchlist-count">
            ${watchlist.length} série${watchlist.length > 1 ? 's' : ''}
          </span>
        </div>

        <div class="watchlist-tabs">
          <button type="button" class="tab-btn active" id="tab-watchlist-shows" aria-pressed="true">Séries à voir</button>
          <button type="button" class="tab-btn" id="tab-watchlist-calendar" aria-pressed="false">Planning des sorties</button>
        </div>

        <div id="watchlist-tab-content"></div>
      </div>
    `

    const tabContent = document.getElementById('watchlist-tab-content')
    const btnShows = document.getElementById('tab-watchlist-shows')
    const btnCalendar = document.getElementById('tab-watchlist-calendar')
    const countEl = document.getElementById('watchlist-count')
    let calendarRequest = 0

    btnShows.addEventListener('click', () => {
      calendarRequest++
      btnShows.classList.add('active')
      btnCalendar.classList.remove('active')
      btnShows.setAttribute('aria-pressed', 'true')
      btnCalendar.setAttribute('aria-pressed', 'false')
      countEl.innerText = `${watchlist.length} série${watchlist.length > 1 ? 's' : ''}`
      renderShowsGrid()
    })

    btnCalendar.addEventListener('click', () => {
      btnShows.classList.remove('active')
      btnCalendar.classList.add('active')
      btnShows.setAttribute('aria-pressed', 'false')
      btnCalendar.setAttribute('aria-pressed', 'true')
      renderCalendarTimeline()
    })

    // Default view
    renderShowsGrid()

    function renderShowsGrid() {
      if (watchlist.length === 0) {
        tabContent.innerHTML = `
          <div class="empty-state" style="grid-column:1/-1;">
            <p class="empty-state-title">Watchlist vide</p>
            <p class="empty-state-text">Ajoutez des séries à votre watchlist depuis leur page de détails</p>
            <button class="btn btn-primary" style="margin-top:16px;" id="go-search">Découvrir des séries</button>
          </div>
        `
        document.getElementById('go-search')?.addEventListener('click', () => router.navigate('/search'))
        return
      }

      tabContent.innerHTML = `
        <div class="poster-grid" id="watchlist-grid">
          ${watchlist.map(item => `
            <div class="watchlist-card-wrapper" data-id="${item.tmdb_id}">
              <div class="series-card" data-id="${item.tmdb_id}">
                ${item.poster_path
                  ? `<img class="poster" src="${IMG.poster(item.poster_path, 'w342')}" alt="${item.series_name}" loading="lazy" />`
                  : `<div class="poster-placeholder"></div>`
                }
                <div class="watchlist-badge" title="Dans la watchlist">👁</div>
                <div class="card-overlay">
                  <div class="card-title">${item.series_name}</div>
                  <button type="button" class="btn btn-sm btn-secondary watchlist-remove" aria-label="Retirer de la watchlist" data-tmdb="${item.tmdb_id}">
                    Retirer
                  </button>
                </div>
              </div>
              <div class="watchlist-note-area" data-tmdb="${item.tmdb_id}">
                <div class="watchlist-note-display ${item.note ? 'has-note' : ''}" data-tmdb="${item.tmdb_id}" title="Cliquer pour ajouter un mémo">
                  ${item.note ? `<span class="watchlist-note-text">${escapeHTML(item.note)}</span>` : `<span class="watchlist-note-placeholder">📝 Ajouter un mémo…</span>`}
                </div>
                <textarea class="watchlist-note-input" data-tmdb="${item.tmdb_id}" placeholder="Ex: Arrêté saison 2, j'attends la saison 3…" style="display:none;">${item.note || ''}</textarea>
              </div>
            </div>
          `).join('')}
        </div>
      `

      // Click on card → detail
      tabContent.querySelectorAll('.series-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.watchlist-remove')) return
          router.navigate(`/series/${card.dataset.id}`)
        })
      })

      // Remove from watchlist
      tabContent.querySelectorAll('.watchlist-remove').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation()
          btn.disabled = true
          try {
            await removeFromWatchlist(session.user.id, parseInt(btn.dataset.tmdb))
            toast.info('Série retirée de la watchlist')
            const idx = watchlist.findIndex(item => item.tmdb_id === parseInt(btn.dataset.tmdb))
            if (idx !== -1) watchlist.splice(idx, 1)
            countEl.innerText = `${watchlist.length} série${watchlist.length > 1 ? 's' : ''}`
            if (btnShows.classList.contains('active')) renderShowsGrid()
            else renderCalendarTimeline()
          } catch (err) {
            toast.error('Erreur: ' + err.message)
          } finally {
            btn.disabled = false
          }
        })
      })

      // Note editing
      tabContent.querySelectorAll('.watchlist-note-display').forEach((display) => {
        display.addEventListener('click', (e) => {
          e.stopPropagation()
          const tmdbId = display.dataset.tmdb
          const area = display.closest('.watchlist-note-area')
          const input = area.querySelector('.watchlist-note-input')
          display.style.display = 'none'
          input.style.display = 'block'
          input.focus()
        })
      })

      tabContent.querySelectorAll('.watchlist-note-input').forEach((input) => {
        const saveNote = async () => {
          const tmdbId = parseInt(input.dataset.tmdb)
          const note = input.value.trim()
          const area = input.closest('.watchlist-note-area')
          const display = area.querySelector('.watchlist-note-display')

          input.style.display = 'none'
          display.style.display = ''

          if (note) {
            display.classList.add('has-note')
            display.innerHTML = `<span class="watchlist-note-text">${escapeHTML(note)}</span>`
          } else {
            display.classList.remove('has-note')
            display.innerHTML = `<span class="watchlist-note-placeholder">📝 Ajouter un mémo…</span>`
          }

          // Update local data
          const item = watchlist.find(w => w.tmdb_id === tmdbId)
          if (item) item.note = note || null

          try {
            await updateWatchlistNote(session.user.id, tmdbId, note || null)
          } catch (err) {
            toast.error('Erreur sauvegarde mémo: ' + err.message)
          }
        }

        input.addEventListener('blur', saveNote)
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            input.blur()
          }
          if (e.key === 'Escape') {
            input.blur()
          }
        })
      })
    }

    async function renderCalendarTimeline() {
      const request = ++calendarRequest
      countEl.textContent = ''
      if (!watchlist.length) {
        tabContent.innerHTML = '<div class="empty-state"><p>Ajoutez des séries pour suivre leurs diffusions.</p></div>'
        return
      }

      tabContent.innerHTML = '<div class="page-loader" role="status" aria-label="Chargement du planning"><div class="spinner"></div></div>'
      const results = await Promise.allSettled(watchlist.map((item) => getSeriesDetails(item.tmdb_id)))
      if (request !== calendarRequest || !tabContent.isConnected) return

      const details = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value ? [result.value] : []
      )
      if (!details.length) {
        tabContent.innerHTML = '<div class="empty-state"><p>Impossible de charger le planning. Sélectionnez de nouveau cet onglet pour réessayer.</p></div>'
        return
      }

      const { aired, week, later } = getReleaseGroups(details)
      const upcoming = week.length + later.length
      countEl.textContent = upcoming === 1 ? '1 sortie prévue' : upcoming + ' sorties prévues'
      const partial = details.length < results.length
        ? '<p class="calendar-release-status" role="status">Le planning de certaines séries est indisponible.</p>'
        : ''
      const releases = [
        renderReleaseGroup('À venir cette semaine', week),
        renderReleaseGroup('Déjà diffusés cette semaine', aired),
        renderReleaseGroup('Plus tard', later)
      ].join('')
      tabContent.innerHTML = partial + (releases || '<div class="empty-state"><p>Aucune diffusion récente ou planifiée pour les séries chargées.</p></div>')
    }

  } catch (err) {
    console.error('Watchlist error:', err)
  }
}
