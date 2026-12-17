// App configuration — the only file you need to edit to go live.
export const CONFIG = {
  // Paste your Apps Script web app URL here (ends in /exec).
  // Leave it empty to run the app in DEMO MODE with sample data stored in this browser only.
  API_URL: 'https://script.google.com/macros/s/AKfycbxOWrsFeeOcsJGd4QVuY3fsCz1oYEbS3-mlvppA3Sj8PPfGrL1t-OnIcITNap6M7RiOIw/exec',

  // Shown in the header and on the join screen.
  CREW_NAME: 'DC Crew',

  // Who to ask for help: shown in the "?" button and wherever the app says to ask someone.
  // The email is stored in two parts so it isn't sitting in the page as one plain address.
  CONTACT_NAME: 'LC',
  CONTACT_EMAIL: ['drlautarocabrera', 'gmail.com'],

  // The Extras tab (bracket challenge, Dream XI). While false it just says "coming soon".
  // Add ?extras to the address to preview it anyway.
  EXTRAS_OPEN: false,

  // How often (ms) to pull fresh data while the app is open.
  REFRESH_MS: 120_000,
};
