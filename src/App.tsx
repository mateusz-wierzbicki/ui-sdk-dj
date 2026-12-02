import { useEffect, useState, type CSSProperties } from "react"
import { Deck } from "./components/deck"
import { Mixer } from "./components/mixer"
import { ShiftProvider } from "./components/shift"

const STAGE = { width: 1600, height: 960, margin: 32 }

function useStageScale() {
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const fit = () =>
      setScale(
        Math.min(
          (window.innerWidth - STAGE.margin) / STAGE.width,
          (window.innerHeight - STAGE.margin) / STAGE.height,
        ),
      )
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])
  return scale
}

function App() {
  const scale = useStageScale()
  return (
    <ShiftProvider>
      <main className="stage" style={{ "--stage-scale": scale } as CSSProperties}>
        <div className="stage-scaler">
          <div className="console">
            <span className="grille" aria-hidden />
            <Deck deck={1} side="left" />
            <Mixer />
            <Deck deck={2} side="right" />
          </div>
        </div>
      </main>
    </ShiftProvider>
  )
}

export { App }
