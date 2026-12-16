// Built once in the Worker. The logged-out page needs no client-side scripts.
const bars = Array.from({length: 26}, (_, i) => {
  const height = Math.round(22 + 75 * Math.cos(i * .29) ** 2 + 29 * Math.sin(i * 1.7) ** 2);
  return `<path class="equalizer-bar" d="M${10 + 8 * i} ${190 - height}v${2 * height}" style="animation-delay:-${i * 86}ms;animation-duration:${1200 + (i % 4) * 110}ms"/>`;
}).join('');

const grooves = Array.from({length: 17}, (_, i) =>
  `<circle r="${64 + i * 4.2}" stroke="#408de2" stroke-opacity="${i % 3 ? '.31' : '.57'}"/>`
).join('');

// Each side has its own bars so the CSS playback control reaches every animation.
const record = `
  <div class="vinyl-player">
    <input id="pause-vinyl" type="checkbox" aria-label="Pause animation">
    <label for="pause-vinyl" title="Pause or resume animation" aria-hidden="true"></label>
    <svg class="record-art" viewBox="0 0 720 380" fill="none" stroke-linecap="round" aria-hidden="true">
      <defs>
        <linearGradient id="acid-spectrum" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="56" y2="324">
          <stop stop-color="#1861eb"/><stop offset=".46" stop-color="#a6ffff"/><stop offset="1" stop-color="#237cfc"/>
        </linearGradient>
        <linearGradient id="acid-ice" x2=".91" y2=".72">
          <stop stop-color="#3395ff"/><stop offset=".5" stop-color="#98ffff"/><stop offset="1" stop-color="#39a1ff"/>
        </linearGradient>
        <radialGradient id="acid-rim">
          <stop stop-color="#07152d"/><stop offset=".91" stop-color="#091f42"/><stop offset="1" stop-color="#030f23"/>
        </radialGradient>
        <linearGradient id="acid-light" x1="0" y1="1" x2="1" y2="0">
          <stop stop-color="#1a78ef" stop-opacity=".04"/><stop offset=".66" stop-color="#92ebff" stop-opacity=".32"/>
          <stop offset="1" stop-color="#2a8ce0" stop-opacity=".08"/>
        </linearGradient>
      </defs>
      <g stroke="url(#acid-spectrum)" stroke-width="5">
        ${bars}
        <g transform="translate(720) scale(-1 1)">${bars}</g>
      </g>
      <g transform="translate(360 190)">
        <circle r="161" stroke="#65c5ff" opacity=".39"/>
        <circle r="174" stroke="#95dfff" opacity=".44" stroke-dasharray="1 8" stroke-width="2"/>
        <g class="vinyl">
          <circle r="142" fill="url(#acid-rim)" stroke="url(#acid-ice)" stroke-width="3"/>
          ${grooves}
          <path d="M-128-61a142 142 0 0 1 73-70M128 61a142 142 0 0 1-73 70" stroke="#aeffff" stroke-width="4"/>
          <path d="M-132-45a140 140 0 0 1 65-78l37 70a61 61 0 0 0-27 33ZM132 45a140 140 0 0 1-65 78L30 53a61 61 0 0 0 27-33Z" fill="url(#acid-light)"/>
          <path d="M-87-110l-5 4 53 59 2-2ZM87 110l5-4-53-59-2 2Z" fill="#8ee7ff" opacity=".42"/>
          <circle cx="136" r="3.3" fill="#b1ffff"/>
          <circle r="58" stroke="#71dbfc" stroke-dasharray="100 20 4 36 28 110 8 59" stroke-width="2"/>
        </g>
        <circle r="53" fill="url(#acid-ice)" stroke="#bafcff" stroke-width="1.5"/>
        <path d="M-38 11h11l12-31 14 45 16-53 10 39h13" stroke="#0c285b" stroke-width="6" stroke-linejoin="round"/>
      </g>
    </svg>
  </div>`;

export const registration = `
  <section class="registration" aria-labelledby="registration-title">
    <h1 id="registration-title">Register to use Music Acid</h1>
    <div class="registration-info">
      <p>Sign in with Google to use the hosted studio. We use your Google account ID to sign you in and add your verified email to the M3DS AI CRM to record your registration. This does not subscribe you to marketing.</p>
      <a class="google-login" href="/auth/google">Continue with Google <span aria-hidden="true">↗</span></a>
      <p class="registration-privacy">Your camera stays off until you start it inside the studio. <a href="https://m3dsai.com/privacy-policy/">Privacy policy</a></p>
    </div>
    ${record}
  </section>`;

export const registrationStyle = `<style>
  .registration {
    display: grid;
    grid-template-columns: minmax(0, .94fr) minmax(0, 1.2fr);
    gap: 18px clamp(20px, 3vw, 50px);
    align-items: center;
    margin: clamp(14px, 2.2vw, 28px) 0;
    padding: clamp(30px, 4.6vw, 64px);
    border-radius: 20px;
    color: #fff;
    background: radial-gradient(ellipse 46% 100% at 76% 50%, #165aa9 0, #0b3264 54%, transparent 98%),
      linear-gradient(112deg, #071933, #0b2548);
  }
  .registration h1 {
    align-self: end;
    font-size: clamp(38px, 4.15vw, 61px);
    line-height: 1.04;
    letter-spacing: -.038em;
    text-wrap: balance;
  }
  .registration-info { align-self: start; color: #d6e9ff; font-size: clamp(15px, 1.25vw, 17px); line-height: 1.55; }
  .google-login {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 24px;
    min-height: 50px;
    padding: 10px 22px;
    margin-block: 24px 16px;
    background: white;
    color: #0a2348;
    border-radius: 10px;
    font-weight: 650;
    text-decoration: none;
  }
  .google-login span { font-size: 19px; }
  .google-login:hover { background: #c0f6ff; }
  .registration-privacy { color: #c3d6f2; font-size: 13px; }
  .registration-privacy a { white-space: nowrap; color: #a2edff; text-underline-offset: 3px; }
  .registration a:focus-visible, #pause-vinyl:focus-visible + label { outline: 3px solid #8ff6ff; outline-offset: 4px; }
  .vinyl-player { grid-area: 1 / 2 / 3 / 3; position: relative; }
  .record-art { display: block; width: 100%; height: auto; }
  .vinyl-player label, #pause-vinyl {
    position: absolute; width: 44px; height: 44px; margin: 0; right: 0; bottom: 0;
    border-radius: 50%; cursor: pointer;
  }
  #pause-vinyl { opacity: 0; z-index: 1; }
  .vinyl-player label { display: grid; place-items: center; color: white; background: #03173699; border: 1px solid #92cdff8a; }
  #pause-vinyl:hover + label { background: #0c4e92; border-color: #98ffff; }
  .vinyl-player label::before { content: ""; width: 5px; height: 14px; border-inline: 4px solid currentColor; box-sizing: content-box; }
  #pause-vinyl:checked + label::before { width: 0; height: 0; margin-left: 3px; border: 8px solid transparent; border-right: 0; border-left: 13px solid currentColor; }
  @media (prefers-reduced-motion: no-preference) {
    .vinyl { transform-origin: 0 0; animation: spin-vinyl 2.2s linear infinite; }
    .equalizer-bar { transform-box: fill-box; transform-origin: center; animation: beat ease-in-out infinite; }
    #pause-vinyl:checked ~ svg :is(.vinyl, .equalizer-bar) { animation-play-state: paused; }
  }
  @keyframes spin-vinyl { to { transform: rotate(1turn); } }
  @keyframes beat {
    0%, 100% { transform: scaleY(.24); }
    24% { transform: scaleY(.96); }
    48% { transform: scaleY(.38); }
    72% { transform: scaleY(.76); }
  }
  @media (prefers-reduced-motion: reduce) {
    #pause-vinyl, .vinyl-player label { display: none; }
  }
  @media (max-width: 800px) {
    .registration {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
      padding: clamp(20px, 5vw, 40px);
      background: radial-gradient(ellipse at 50% 28%, #144782 0, transparent 50%), #081e3d;
    }
    .registration h1 { font-size: clamp(30px, 7vw, 40px); text-align: center; }
    .vinyl-player { grid-area: 2 / 1; width: min(100%, 430px); margin: auto auto 24px; }
    .vinyl-player label, #pause-vinyl { bottom: -22px; }
    .google-login { display: flex; margin-block: 18px 14px; }
    .registration-info { font-size: 14px; }
  }
</style>`;
