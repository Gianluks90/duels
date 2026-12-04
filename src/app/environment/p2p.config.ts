/** Configurazione del canale P2P (peerodactyl su Trystero), identica per host e guest. */
export const P2P_CONFIG: { appId: string; turnUrl: string | undefined } = {
  /** Isola le nostre stanze da quelle di altre app sugli stessi relay pubblici. */
  appId: 'duels-2026',
  /** Endpoint (es. Cloudflare Worker) che restituisce `[{ urls, username, credential }]`, con CORS
   * per l'origine dell'app: il segreto del provider TURN resta lì, mai qui. Senza, la connessione
   * diretta fallisce su diverse reti (mobile con CGNAT, firewall aziendali) — e il fallimento è
   * silenzioso, anche con un endpoint giù o un formato sbagliato. */
  turnUrl: 'https://peerodactyl-turn.gianluks90.workers.dev/',
};
