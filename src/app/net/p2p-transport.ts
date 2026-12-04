import { trysteroTransport, type TransportFactory } from 'peerodactyl';
import { P2P_CONFIG } from '../environment/p2p.config';

/** Trystero via import dinamico: si scarica solo quando si apre davvero un canale. */
export const p2pTransport: TransportFactory = async (roomId) => {
  const { joinRoom } = await import('trystero');
  const factory = trysteroTransport(
    joinRoom,
    { appId: P2P_CONFIG.appId },
    { turnUrl: P2P_CONFIG.turnUrl },
  );
  return factory(roomId);
};
