import { useLayoutEffect, useState } from "react"

const HEIGHT = 1120
const MIN_WIDTH = 1480
const MAX_WIDTH = 2240

type Stage = { width: number; height: number; scale: number }

function fitStage(viewportWidth: number, viewportHeight: number): Stage {
  const margin = Math.round(Math.min(48, Math.max(12, Math.min(viewportWidth, viewportHeight) * 0.03)))
  const availableWidth = viewportWidth - margin * 2
  const availableHeight = viewportHeight - margin * 2

  let scale = availableHeight / HEIGHT
  let width = availableWidth / scale
  if (width < MIN_WIDTH) {
    width = MIN_WIDTH
    scale = availableWidth / MIN_WIDTH
  } else if (width > MAX_WIDTH) {
    width = MAX_WIDTH
  }
  return { width: Math.round(width), height: HEIGHT, scale }
}

function useStage() {
  const [stage, setStage] = useState<Stage>(() => fitStage(window.innerWidth, window.innerHeight))
  useLayoutEffect(() => {
    const fit = () => setStage(fitStage(window.innerWidth, window.innerHeight))
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])
  return stage
}

export { fitStage, useStage, type Stage }
