import type { TransportFactory } from 'peerodactyl';
import type { PlayerId } from '../models/player.model';
import { PeerLink } from './peer-link';

const ACK_TIMEOUT_MS = 2000;
/** Argine allo spam di un client manomesso: il cooldown del mittente è solo lato suo. */
const MIN_INCOMING_GAP_MS = 1000;

export interface Emote {
  by: PlayerId;
  emoteId: string;
  sentAt: number;
}

export type EmoteMessage = { kind: 'emote'; emote: Emote } | { kind: 'ack'; sentAt: number };

export interface EmoteRelayHooks {
  /** Mostra il fumetto (propria emote o ricevuta via P2P). */
  show(emote: Emote): void;
  /** Consegna via Firestore quando il P2P non c'è o non conferma. */
  fallback(emote: Emote): Promise<void>;
}

/**
 * Consegna delle emote: P2P con conferma di ricezione, altrimenti Firestore. Se si perde solo la
 * conferma l'emote arriva due volte, con lo stesso `sentAt`: il ricevente la deduplica.
 */
export class EmoteRelay {
  private readonly link: PeerLink<EmoteMessage>;
  private readonly pending = new Map<number, ReturnType<typeof setTimeout>>();
  private role: PlayerId | null = null;
  private lastIncomingAt = 0;

  constructor(
    transport: TransportFactory,
    private readonly hooks: EmoteRelayHooks,
    private readonly ackTimeoutMs = ACK_TIMEOUT_MS,
    retryDelayMs?: number,
  ) {
    this.link = new PeerLink<EmoteMessage>(transport, (m) => this.receive(m), retryDelayMs);
  }

  get ready(): boolean {
    return this.link.ready;
  }

  connect(code: string, role: PlayerId): void {
    this.role = role;
    this.link.connect(code, role);
  }

  async send(emote: Emote): Promise<void> {
    if (!this.link.ready) return this.hooks.fallback(emote);
    this.hooks.show(emote);
    this.pending.set(
      emote.sentAt,
      setTimeout(() => {
        this.pending.delete(emote.sentAt);
        void this.hooks.fallback(emote);
      }, this.ackTimeoutMs),
    );
    this.link.send({ kind: 'emote', emote });
  }

  disconnect(): void {
    for (const timer of this.pending.values()) clearTimeout(timer);
    this.pending.clear();
    this.link.disconnect();
  }

  private receive(message: EmoteMessage): void {
    if (message?.kind === 'ack') {
      clearTimeout(this.pending.get(message.sentAt));
      this.pending.delete(message.sentAt);
      return;
    }
    if (message?.kind !== 'emote') return;
    const { emoteId, sentAt } = message.emote ?? {};
    if (typeof emoteId !== 'string' || typeof sentAt !== 'number') return;
    const now = Date.now();
    if (now - this.lastIncomingAt < MIN_INCOMING_GAP_MS) return;
    this.lastIncomingAt = now;
    this.link.send({ kind: 'ack', sentAt });
    // Il mittente è per forza l'avversario: non ci si fida del campo `by` ricevuto.
    this.hooks.show({ by: this.role === 'host' ? 'guest' : 'host', emoteId, sentAt });
  }
}
