import { HugeiconsIcon } from "@hugeicons/react"
import { GithubIcon } from "@hugeicons/core-free-icons"
import { useEffect, useState } from "react"

const REPO = "mateusz-wierzbicki/ui-sdk-dj"
const REPO_URL = `https://github.com/${REPO}`
const CACHE_KEY = "ui-sdk-dj:github-stars"
/** GitHub allows 60 anonymous API calls an hour per visitor, so one count lasts ten minutes. */
const CACHE_MS = 10 * 60 * 1000
const ROLL_MS = 1100

function cachedStars(): number | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as { stars: number; at: number } | null
    return saved && typeof saved.stars === "number" && Date.now() - saved.at < CACHE_MS ? saved.stars : null
  } catch {
    return null
  }
}

/** The repository's star count, or null until it's known (or while the repo is private). */
function useStars() {
  const [stars, setStars] = useState<number | null>(cachedStars)
  useEffect(() => {
    if (stars !== null) return
    const controller = new AbortController()
    fetch(`https://api.github.com/repos/${REPO}`, { signal: controller.signal, headers: { Accept: "application/vnd.github+json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { stargazers_count?: unknown } | null) => {
        const count = data?.stargazers_count
        if (typeof count !== "number") return
        setStars(count)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ stars: count, at: Date.now() }))
        } catch {
          // Storage can be blocked; the count still shows.
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [stars])
  return stars
}

/** Counts up to the target like an odometer settling, or jumps straight there with reduced motion. */
function useRollUp(target: number | null) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (target === null) return
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = still ? 1 : Math.min(1, (now - start) / ROLL_MS)
      setShown(Math.round(target * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return target === null ? null : shown
}

/** Three LCD digits: the exact count up to 999, then thousands ("1K", "12K"). */
function readout(stars: number | null) {
  if (stars === null) return "---"
  return stars < 1000 ? String(stars) : `${Math.min(999, Math.floor(stars / 1000))}K`
}

/** A key as wide as Key Lock: the GitHub mark on top, the repo's star count on a small LCD below. */
function GithubPlate() {
  const stars = useStars()
  const shown = useRollUp(stars)
  return (
    <a
      className="led-button github-plate"
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={stars === null ? "UI SDK DJ on GitHub" : `UI SDK DJ on GitHub, ${stars} ${stars === 1 ? "star" : "stars"}`}
    >
      <HugeiconsIcon className="github-plate-mark" icon={GithubIcon} size={17} strokeWidth={1.6} aria-hidden />
      <span className="star-lcd" aria-hidden>
        <span className="star-lcd-ghost">888</span>
        <span className="star-lcd-value">{readout(shown)}</span>
      </span>
    </a>
  )
}

export { GithubPlate }
