'use client'

import React, { useEffect, useRef, useState } from 'react'

import { matchReviews, type ReviewQuery } from '@/public/reviewFilter'
import type { ReviewsPageView } from '@/public/types'

type Chip = { text: string; searchText: boolean }

const FOLD_MS = 600
const FILTER_MS = 800
const CLEAR_MS = 400
const FOLD_PROPS = ['height', 'paddingTop', 'paddingBottom', 'marginTop', 'marginBottom'] as const

/** The measured box of an element, as the keyframe jQuery's slideToggle animates. */
function boxOf(el: HTMLElement): Keyframe {
  const style = getComputedStyle(el)
  const box: Keyframe = {}
  for (const prop of FOLD_PROPS) box[prop] = style[prop]
  return box
}

const collapsedBox = (): Keyframe => Object.fromEntries(FOLD_PROPS.map((prop) => [prop, '0px']))

export function ReviewsView({ view }: { view: ReviewsPageView }): React.JSX.Element {
  const { groups, reviews, ui } = view
  const [panelOpen, setPanelOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [folded, setFolded] = useState<boolean[]>(() => groups.map(() => false))
  const [checked, setChecked] = useState<string[]>([])
  const [searchText, setSearchText] = useState('')
  const [chips, setChips] = useState<Chip[]>([])
  const [query, setQuery] = useState<ReviewQuery>({ kind: 'all' })
  const [popupSrc, setPopupSrc] = useState<string | null>(null)
  const [popupOpen, setPopupOpen] = useState(false)
  const lists = useRef<Array<HTMLDivElement | null>>([])
  const animations = useRef<Array<Animation | undefined>>([])
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  // The page cannot scroll while the panel or the popup is open.
  const locked = panelOpen || popupOpen
  useEffect(() => {
    document.documentElement.classList.toggle('popup-open', locked)
    document.body.classList.toggle('popup-open', locked)
  }, [locked])
  useEffect(
    () => () => {
      document.documentElement.classList.remove('popup-open')
      document.body.classList.remove('popup-open')
    },
    [],
  )
  useEffect(() => {
    const pending = timers.current
    const running = animations.current
    return () => {
      pending.forEach((timer) => clearTimeout(timer))
      pending.clear()
      running.forEach((animation) => animation?.cancel())
    }
  }, [])

  const later = (run: () => void, ms: number): void => {
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      run()
    }, ms)
    timers.current.add(timer)
  }

  const toggleGroup = (index: number): void => {
    const list = lists.current[index]
    const collapsing = !folded[index]
    setFolded((prev) => prev.map((value, i) => (i === index ? collapsing : value)))
    if (!list) return
    animations.current[index]?.cancel()
    if (collapsing) {
      const from = boxOf(list)
      list.style.overflow = 'hidden'
      const animation = list.animate([from, collapsedBox()], { duration: FOLD_MS, easing: 'ease' })
      animations.current[index] = animation
      animation.onfinish = () => {
        list.style.display = 'none'
        list.style.overflow = ''
      }
    } else {
      list.style.display = ''
      const to = boxOf(list)
      list.style.overflow = 'hidden'
      const animation = list.animate([collapsedBox(), to], { duration: FOLD_MS, easing: 'ease' })
      animations.current[index] = animation
      animation.onfinish = () => {
        list.style.overflow = ''
      }
    }
  }

  const runFilter = (): void => {
    const next: ReviewQuery = { kind: 'filter', categoryIds: checked }
    setLoading(true)
    setPanelOpen(false)
    setSearchText('')
    const names = groups.flatMap((group) => group.options.filter((option) => checked.includes(option.id)).map((option) => option.label))
    if (checked.length === 0) setChips([])
    else if (matchReviews(reviews, next).length === 0) setChips([{ text: ui.noResultText, searchText: true }])
    else setChips(names.map((text) => ({ text, searchText: false })))
    later(() => {
      setQuery(next)
      setLoading(false)
    }, FILTER_MS)
  }

  const runClear = (): void => {
    setLoading(true)
    setPanelOpen(false)
    later(() => {
      setSearchText('')
      setChecked([])
      setChips([])
      setQuery({ kind: 'all' })
      setLoading(false)
    }, CLEAR_MS)
  }

  const runSearch = (): void => {
    const next: ReviewQuery = { kind: 'search', text: searchText }
    setLoading(true)
    setChecked([])
    if (searchText === '') setChips([])
    else if (matchReviews(reviews, next).length === 0) setChips([{ text: ui.noResultText, searchText: true }])
    else setChips([{ text: `${ui.searchPrefix}${searchText}`, searchText: true }])
    later(() => {
      setQuery(next)
      setLoading(false)
    }, FILTER_MS)
  }

  const openPopup = (src: string): void => {
    setPopupSrc(src)
    setPopupOpen(true)
  }

  const shownIds = new Set(matchReviews(reviews, query).map((review) => review.id))

  return (
    <main className="main">
      <div className={`loading-ajax${loading ? ' active' : ''}`}>
        <svg
          version="1.1"
          id="loader-1"
          xmlns="http://www.w3.org/2000/svg"
          xmlnsXlink="http://www.w3.org/1999/xlink"
          x="0px"
          y="0px"
          width="40px"
          height="40px"
          viewBox="0 0 40 40"
          enableBackground="new 0 0 40 40"
          xmlSpace="preserve"
        >
          <path
            opacity="0.2"
            fill="#000"
            d="M20.201,5.169c-8.254,0-14.946,6.692-14.946,14.946c0,8.255,6.692,14.946,14.946,14.946s14.946-6.691,14.946-14.946C35.146,11.861,28.455,5.169,20.201,5.169z M20.201,31.749c-6.425,0-11.634-5.208-11.634-11.634c0-6.425,5.209-11.634,11.634-11.634c6.425,0,11.633,5.209,11.633,11.634C31.834,26.541,26.626,31.749,20.201,31.749z"
          ></path>
          <path fill="#000" d="M26.013,10.047l1.654-2.866c-2.198-1.272-4.743-2.012-7.466-2.012h0v3.312h0C22.32,8.481,24.301,9.057,26.013,10.047z">
            <animateTransform attributeType="xml" attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="0.5s" repeatCount="indefinite"></animateTransform>
          </path>
        </svg>
      </div>
      <section className="section-review-beforeafter">
        <div className="review-beforeafter-title-content">
          <h1 className="review-beforeafter-title">{view.heading}</h1>
        </div>
        <div className={`review-beforeafter-filter-content${panelOpen ? ' active' : ''}`}>
          <div className="review-beforeafter-filter-wrapper">
            {groups.map((group, index) => (
              <React.Fragment key={`${group.label}-${index}`}>
                <label className={`review-beforeafter-filter-label${folded[index] ? ' hide-option' : ''}`} onClick={() => toggleGroup(index)}>
                  {group.label}
                </label>
                <div
                  className={`review-beforeafter-filter-list${group.twoColumn ? ' two-column' : ''}`}
                  ref={(el) => {
                    lists.current[index] = el
                  }}
                >
                  {group.options.map((option) => (
                    <div className="review-beforeafter-filter-item" key={option.id}>
                      <input
                        type="checkbox"
                        className="review-beforeafter-filter-input"
                        value={option.id}
                        checked={checked.includes(option.id)}
                        onChange={(event) =>
                          setChecked((prev) => (event.target.checked ? [...prev, option.id] : prev.filter((id) => id !== option.id)))
                        }
                      />
                      <div className="review-beforeafter-filter-checkbox">
                        <span>{option.label}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </React.Fragment>
            ))}
          </div>
          <div className="review-beforeafter-filter-btn-wrapper">
            <button id="btn-clear" className="review-beforeafter-filter-btn" onClick={runClear}>
              {ui.clearLabel}
            </button>
            <button id="btn-filter" className="review-beforeafter-filter-btn" onClick={runFilter}>
              {ui.submitLabel}
            </button>
          </div>
        </div>
        <div
          className="review-beforeafter-content"
          onClick={(event) => {
            // The filter button toggles the panel itself; any other tap in the content closes it.
            if (panelOpen && !(event.target as Element).closest('.review-beforeafter-bth-filter')) setPanelOpen(false)
          }}
        >
          <div className="review-beforeafter-search-wrapper">
            <button className="review-beforeafter-bth-filter" onClick={() => setPanelOpen((open) => !open)}></button>
            <input
              className="review-beforeafter-search search-field"
              type="text"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyUp={(event) => {
                if (event.key === 'Enter') runSearch()
              }}
            />
            <button className="review-beforeafter-search-btn search-submit" onClick={runSearch}></button>
          </div>
          <div className="review-beforeafter-tags-filter-wrapper">
            {chips.map((chip, chipIndex) => (
              <div className={`review-beforeafter-tags-filter${chip.searchText ? ' search-text' : ''}`} key={`${chip.text}-${chipIndex}`}>
                {chip.text}
              </div>
            ))}
          </div>
          <div className="review-beforeafter-list">
            {reviews.map((review) => (
              <div
                className={`review-beforeafter-item ${review.codes.join(' ')}`}
                key={review.id}
                style={shownIds.has(review.id) ? undefined : { display: 'none' }}
              >
                <div className="review-beforeafter-item-img">
                  <img
                    src={review.card.url}
                    alt={review.alt}
                    width={review.card.width}
                    height={review.card.height}
                    loading="lazy"
                    onClick={() => openPopup(review.popup.url)}
                  />
                </div>
                <div className="review-beforeafter-item-detail">
                  <div className="review-beforeafter-item-tag">
                    {review.tags.map((tag, tagIndex) => (
                      <div className="review-beforeafter-item-tag-item" key={`${tag}-${tagIndex}`}>
                        {tag}
                      </div>
                    ))}
                  </div>
                  <button className="review-beforeafter-btn" onClick={() => openPopup(review.popup.url)}></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div
        className={`review-beforeafter-popup${popupOpen ? ' is-open' : ''}`}
        onClick={(event) => {
          if (event.target === event.currentTarget) setPopupOpen(false)
        }}
      >
        <div className="review-beforeafter-popup-wrapper">
          <a
            className="review-beforeafter-popup-close-btn"
            onClick={(event) => {
              event.preventDefault()
              setPopupOpen(false)
            }}
          ></a>
          <div className="review-beforeafter-popup-img">{popupSrc ? <img src={popupSrc} alt="" /> : null}</div>
        </div>
      </div>
    </main>
  )
}
