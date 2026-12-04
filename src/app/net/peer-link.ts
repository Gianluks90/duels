import { PeerodactylClient, type TransportFactory } from 'peerodactyl';
import type { PlayerId } from '../models/player.model';

const RETRY_DELAY_MS = 10_000;

/**
 * Canale host↔guest di una partita sopra peerodactyl, con messaggi simmetrici: il chiamante usa
 * send()/onMessage senza curarsi del ruolo. È solo un acceleratore: ogni funzionalità deve
 * continuare a funzionare quando `ready` è false.
 */
export class PeerLink<M> {
  private client: PeerodactylClient<M, M, null> | null = null;
  private code: string | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Cambia a ogni connect/disconnect: scarta i risultati asincroni di sessioni chiuse. */
  private generation = 0;

  constructor(
    private readonly transport: TransportFactory,
    private readonly onMessage: (message: M) => void,
    private readonly retryDelayMs = RETRY_DELAY_MS,
  ) {}

  /** true solo se l'altro capo è collegato adesso. */
  get ready(): boolean {
    const state = this.client?.state;
    if (state?.status === 'connected') return true;
    return state?.status === 'hosting' && state.players.some((p) => !p.isHost && !p.away);
  }

  /** Idempotente a parità di codice. */
  connect(code: string, role: PlayerId): void {
    if (code === this.code) return;
    this.disconnect();
    this.code = code;

    // storageKey false: dopo un reload il codice arriva di nuovo dal GameDoc, non serve rejoin().
    const client = new PeerodactylClient<M, M, null>({
      transport: this.transport,
      storageKey: false,
    });
    this.client = client;
    // Sull'host `broadcast` fa scattare anche il proprio 'event': si ascolta un solo verso per ruolo.
    client.on('intent', (message) => this.onMessage(message));
    client.on('event', (message) => {
      if (!client.isHost) this.onMessage(message);
    });
    client.on('ended', () => this.scheduleRetry(code, role, this.generation));

    void this.open(code, role, this.generation);
  }

  send(message: M): void {
    const client = this.client;
    if (!client || !this.ready) return;
    if (client.isHost) client.broadcast(message);
    else client.sendIntent(message);
  }

  disconnect(): void {
    this.generation++;
    clearTimeout(this.retryTimer);
    this.client?.leave();
    this.client = null;
    this.code = null;
  }

  private async open(code: string, role: PlayerId, generation: number): Promise<void> {
    const client = this.client;
    if (!client || generation !== this.generation) return;
    try {
      if (role === 'host') await client.hostRoom({ code });
      else await client.joinRoom(code);
    } catch {
      // Tipicamente l'host non ha ancora aperto la stanza, o i relay non rispondono.
      this.scheduleRetry(code, role, generation);
    }
  }

  private scheduleRetry(code: string, role: PlayerId, generation: number): void {
    if (generation !== this.generation) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.open(code, role, generation), this.retryDelayMs);
  }
}
