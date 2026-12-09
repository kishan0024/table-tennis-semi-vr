import './landing.css'

export default function Landing() {
  return (
    <>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-intro">
          <h1 id="landing-title">Own the <span>table.</span></h1>
          <p>Pick your player and step onto the court. Practice, play the CPU, or challenge a friend.</p>
          <div className="landing-actions">
            <a className="practice-start" href="#players">Pick your player</a>
            <a className="landing-text-link" href="#modes">Explore game modes</a>
          </div>
        </div>

        <div className="landing-art" aria-hidden="true">
          <div className="landing-art-sun" />
          <div className="landing-art-floor" />
          <div className="landing-art-table">
            <span className="landing-art-net" />
          </div>
          <img className="landing-art-ren" src="/avatars/ren-landing.webp" width="480" height="720" alt="" />
          <img className="landing-art-mira" src="/avatars/mira-landing.webp" width="480" height="720" alt="" />
          <span className="landing-art-ball" />
        </div>
      </section>

      <section className="landing-modes" id="modes" aria-labelledby="modes-title" tabIndex={-1}>
        <h2 id="modes-title">Choose your game</h2>
        <div className="landing-mode-grid">
          <article className="landing-mode">
            <h3>Practice court</h3>
            <p>Read the bounce and work on your forehand and backhand with a steady stream of feeds.</p>
            <a className="club-button" href="#practice">Set up practice</a>
          </article>
          <article className="landing-mode">
            <h3>Match vs CPU</h3>
            <p>Choose Easy, Normal, Hard, or Extreme. Reach 11 points with a two-point lead to win.</p>
            <a className="club-button" href="#match">Set up a match</a>
          </article>
          <article className="landing-mode">
            <h3>1v1 Player</h3>
            <p>Share a private room code and play a friend on another device.</p>
            <a className="club-button" href="#online">Set up 1v1</a>
          </article>
        </div>
      </section>
    </>
  )
}
