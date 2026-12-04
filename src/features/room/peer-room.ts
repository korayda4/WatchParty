import type { DataConnection, Peer as PeerType } from "peerjs";
import { hmac, randomSecret, safeEqual } from "@/core/lib/crypto";
import type {
  CallKind,
  CallOptions,
  LatencyProbe,
  MediaLink,
  MediaSession,
  MessageBus,
  MessageOf,
} from "@/core/realtime/contracts";
import { sanitizeTuning } from "@/core/realtime/sdp";
import { sdpTransformFor, wrapMediaConnection } from "./media-session";
import type { HandshakeMessage, RoomMessage, RoomRole, RoomState } from "./protocol";
import type { RoomCredentials } from "./session-store";

const RETRY_MS = 2500;
const HELLO_TIMEOUT_MS = 8000;
const PING_MS = 3000;
const BACKLOG_LIMIT = 100;

export const hostPeerId = (roomId: string) => `wf-${roomId}`;

type Wire = RoomMessage | HandshakeMessage;
type Handler = (msg: RoomMessage) => void;
type CallHandler = (s: MediaSession) => void;
type Hello = MessageOf<HandshakeMessage, "hs-hello">;

const proofInput = (side: "host" | "guest", roomId: string, nonce: string) => `${side}|${roomId}|${nonce}`;

/**
 * Two-person room over PeerJS.
 *
 * The host owns a peer id derived from the unguessable room id. A guest
 * connects and either:
 *  - proves a stored credential (HMAC challenge-response, both directions) and
 *    is let in automatically — this is what makes page reloads seamless, or
 *  - waits for the host to approve; approval mints a new credential.
 * Only one guest can be active at a time: anyone else is told the room is full
 * straight away, and the same guest joining from a second tab retires the first.
 */
export class PeerRoom implements MessageBus<RoomMessage>, MediaLink, LatencyProbe {
  private peer: PeerType | null = null;
  private conn: DataConnection | null = null;
  private pending: { conn: DataConnection; hello: Hello; markActive: () => void } | null = null;
  /** clientId of the guest behind `conn` (host side). */
  private activeClientId: string | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private backlog: RoomMessage[] = [];
  private callHandlers = new Map<CallKind, Set<CallHandler>>();
  private callBacklog: { kind: CallKind; session: MediaSession }[] = [];
  private stateListeners = new Set<() => void>();
  private latencyListeners = new Set<() => void>();
  private latency: number | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private state: RoomState;

  constructor(
    private readonly roomId: string,
    role: RoomRole,
    private readonly name: string,
    private readonly creds: RoomCredentials,
  ) {
    this.state = { status: "starting", role, remoteName: null, pendingRequest: null, error: null, everConnected: false };
  }

  // ---- state store (for useSyncExternalStore) ----
  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.stateListeners.add(listener);
    return () => void this.stateListeners.delete(listener);
  };
  private setState(patch: Partial<RoomState>) {
    this.state = { ...this.state, ...patch };
    this.stateListeners.forEach((l) => l());
  }

  // ---- LatencyProbe ----
  getLatency = () => this.latency;
  subscribeLatency = (listener: () => void) => {
    this.latencyListeners.add(listener);
    return () => void this.latencyListeners.delete(listener);
  };

  // ---- lifecycle ----
  async start() {
    const { Peer } = await import("peerjs");
    if (this.destroyed) return;
    const isHost = this.state.role === "host";
    const peer = isHost ? new Peer(hostPeerId(this.roomId)) : new Peer();
    this.peer = peer;

    peer.on("open", () => {
      if (isHost) this.setState({ status: this.conn ? "connected" : "waiting-guest", error: null });
      else this.connectToHost();
    });
    peer.on("disconnected", () => {
      if (!this.destroyed && !peer.destroyed) peer.reconnect();
    });
    peer.on("connection", (c) => this.onIncomingConnection(c));
    peer.on("call", (mc) => {
      if (!this.conn || mc.peer !== this.conn.peer) return mc.close();
      const meta = mc.metadata as { kind?: CallKind; tuning?: unknown } | undefined;
      const kind: CallKind = meta?.kind === "screen" || meta?.kind === "camera" ? meta.kind : "voice";
      this.deliverCall(kind, wrapMediaConnection(mc, sanitizeTuning(meta?.tuning)));
    });
    peer.on("error", (err) => {
      if (this.destroyed) return;
      if (err.type === "unavailable-id") {
        // Our previous tab (before reload) is still registered; it frees up shortly.
        this.setState({ status: "starting", error: "Oda yeniden açılıyor…" });
        peer.destroy();
        this.schedule(() => this.start());
      } else if (err.type === "peer-unavailable") {
        this.setState({ status: "host-offline" });
        this.schedule(() => this.connectToHost());
      } else if (err.type === "network" || err.type === "server-error" || err.type === "socket-error") {
        this.setState({ error: "Sunucu bağlantısı koptu, yeniden deneniyor…" });
      } else {
        this.setState({ status: "error", error: err.message });
      }
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.stopPing();
    this.conn?.close();
    this.pending?.conn.close();
    this.peer?.destroy();
    this.handlers.clear();
    this.callHandlers.clear();
  }

  private schedule(fn: () => void) {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => !this.destroyed && fn(), RETRY_MS);
  }

  private sendWire(c: DataConnection, msg: Wire) {
    if (c.open) void c.send(msg);
  }

  // ---- shared: an authenticated connection ----
  private onActiveData(c: DataConnection, raw: unknown) {
    const msg = raw as Wire;
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;
    if (msg.t === "ping") return this.sendWire(c, { t: "pong", at: msg.at });
    if (msg.t === "pong") return this.recordLatency(Date.now() - msg.at);
    if (msg.t.startsWith("hs-")) return;
    this.dispatch(msg as RoomMessage);
  }

  private onConnected(c: DataConnection, remoteName: string) {
    this.setState({ status: "connected", remoteName, pendingRequest: null, everConnected: true, error: null });
    this.stopPing();
    const ping = () => this.sendWire(c, { t: "ping", at: Date.now() });
    ping();
    this.pingTimer = setInterval(ping, PING_MS);
  }

  private onPeerGone() {
    this.stopPing();
    this.backlog = [];
    this.callBacklog.forEach(({ session }) => session.close());
    this.callBacklog = [];
    this.dispatch({ t: "peer-left" });
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.latency = null;
    this.latencyListeners.forEach((l) => l());
  }

  private recordLatency(rtt: number) {
    if (rtt < 0 || rtt > 30_000) return;
    this.latency = this.latency === null ? rtt : Math.round(this.latency * 0.7 + rtt * 0.3);
    this.latencyListeners.forEach((l) => l());
  }

  // ---- guest side ----
  private connectToHost() {
    if (!this.peer || this.destroyed) return;
    const c = this.peer.connect(hostPeerId(this.roomId), { reliable: true });
    const nonce = randomSecret(16);
    const secret = this.creds.guestSecret();
    let authed = false;

    c.on("open", () => {
      this.conn = c;
      this.setState({ status: secret ? "authenticating" : "waiting-approval", error: null });
      this.sendWire(c, { t: "hs-hello", name: this.name, clientId: this.creds.clientId, nonce, hasCredential: !!secret });
    });

    c.on("data", async (raw) => {
      if (authed) return this.onActiveData(c, raw);
      const msg = raw as HandshakeMessage;
      switch (msg?.t) {
        case "hs-challenge": {
          if (!secret) return;
          const expected = await hmac(secret, proofInput("host", this.roomId, nonce));
          if (!safeEqual(expected, msg.proof)) {
            // Someone else is holding the host id. Don't talk to them.
            this.setState({ status: "error", error: "Oda sahibi doğrulanamadı." });
            c.close();
            return;
          }
          this.sendWire(c, { t: "hs-auth", proof: await hmac(secret, proofInput("guest", this.roomId, msg.nonce)) });
          return;
        }
        case "hs-pending":
          this.setState({ status: "waiting-approval" });
          return;
        case "hs-welcome":
          if (typeof msg.secret === "string" && msg.secret.length >= 32) this.creds.saveGuestSecret(msg.secret);
          authed = true;
          this.onConnected(c, String(msg.name).slice(0, 40));
          return;
        case "hs-rejected":
          this.setState({ status: "rejected" });
          this.destroy();
          return;
        case "hs-full":
          this.setState({ status: "full" });
          this.destroy();
          return;
      }
    });

    // Retired by a newer tab of ours: stop here instead of reconnecting (which would retire that tab in turn).
    c.on("data", (raw) => {
      if ((raw as HandshakeMessage)?.t === "hs-replaced") {
        this.setState({ status: "replaced", remoteName: null });
        this.destroy();
      }
    });

    c.on("close", () => {
      if (this.destroyed || this.conn !== c) return;
      this.conn = null;
      if (authed) this.onPeerGone();
      this.setState({ status: "host-offline", remoteName: null });
      this.schedule(() => this.connectToHost());
    });
  }

  // ---- host side ----
  private onIncomingConnection(c: DataConnection) {
    if (this.state.role !== "host") return c.close();
    let phase: "hello" | "challenged" | "pending" | "active" = "hello";
    let hello: Hello | null = null;
    let hostNonce = "";
    let grant: { name: string; secret: string } | null = null;
    const helloTimer = setTimeout(() => phase === "hello" && c.close(), HELLO_TIMEOUT_MS);
    const markActive = () => {
      phase = "active";
    };

    c.on("data", async (raw) => {
      if (phase === "active") return this.onActiveData(c, raw);
      const msg = raw as HandshakeMessage;

      if (phase === "hello" && msg?.t === "hs-hello") {
        clearTimeout(helloTimer);
        hello = {
          t: "hs-hello",
          name: String(msg.name ?? "Misafir").slice(0, 40) || "Misafir",
          clientId: String(msg.clientId ?? "").slice(0, 64),
          nonce: String(msg.nonce ?? "").slice(0, 64),
          hasCredential: !!msg.hasCredential,
        };
        // Two people per room: a different person gets "full" at once, without bothering the host.
        const someoneElseIn = !!this.conn && this.conn !== c && this.conn.open && this.activeClientId !== hello.clientId;
        const someoneElseAsking = !!this.pending && this.pending.conn !== c && this.pending.hello.clientId !== hello.clientId;
        if (someoneElseIn || someoneElseAsking) {
          phase = "pending";
          this.turnAway(c);
          return;
        }
        grant = hello.hasCredential ? this.creds.findGuest(hello.clientId) : null;
        if (grant) {
          phase = "challenged";
          hostNonce = randomSecret(16);
          const proof = await hmac(grant.secret, proofInput("host", this.roomId, hello.nonce));
          this.sendWire(c, { t: "hs-challenge", nonce: hostNonce, proof });
        } else {
          phase = "pending";
          this.requestApproval(c, hello, markActive);
        }
        return;
      }

      if (phase === "challenged" && msg?.t === "hs-auth" && hello && grant) {
        const expected = await hmac(grant.secret, proofInput("guest", this.roomId, hostNonce));
        if (safeEqual(expected, msg.proof)) {
          phase = "active";
          this.activate(c, hello.name, hello.clientId, null);
        } else {
          phase = "pending";
          this.requestApproval(c, hello, markActive);
        }
      }
    });

    c.on("close", () => {
      clearTimeout(helloTimer);
      if (this.pending?.conn === c) {
        this.pending = null;
        this.setState({ pendingRequest: null });
      }
      if (this.conn === c && !this.destroyed) {
        this.conn = null;
        this.activeClientId = null;
        this.setState({ status: "waiting-guest", remoteName: null });
        this.onPeerGone();
      }
    });

  }

  /** Tell a third person the room is full; the short delay lets the message leave before the channel closes. */
  private turnAway(c: DataConnection) {
    this.sendWire(c, { t: "hs-full" });
    setTimeout(() => c.close(), 300);
  }

  private requestApproval(c: DataConnection, hello: Hello, markActive: () => void) {
    if (this.pending && this.pending.conn !== c) {
      // Same person asking again (e.g. reloaded while waiting): the newer request replaces the old one.
      this.pending.conn.close();
    }
    this.pending = { conn: c, hello, markActive };
    this.sendWire(c, { t: "hs-pending" });
    this.setState({ pendingRequest: { name: hello.name } });
  }

  private activate(c: DataConnection, name: string, clientId: string, newSecret: string | null) {
    const previous = this.conn;
    this.conn = c;
    this.activeClientId = clientId;
    if (previous && previous !== c) {
      // Same guest, newer tab (or a reload): retire the old connection so it doesn't fight back.
      this.sendWire(previous, { t: "hs-replaced" });
      setTimeout(() => previous.close(), 300);
      this.onPeerGone();
    }
    this.sendWire(c, { t: "hs-welcome", name: this.name, ...(newSecret ? { secret: newSecret } : {}) });
    this.onConnected(c, name);
  }

  accept() {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    const secret = randomSecret(32);
    this.creds.saveGuest(p.hello.clientId, p.hello.name, secret);
    p.markActive();
    this.activate(p.conn, p.hello.name, p.hello.clientId, secret);
  }

  reject() {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.sendWire(p.conn, { t: "hs-rejected" });
    setTimeout(() => p.conn.close(), 300);
    this.setState({ pendingRequest: null });
  }

  // ---- MessageBus ----
  send(msg: RoomMessage) {
    if (this.conn && this.state.status === "connected") this.sendWire(this.conn, msg);
  }

  on<T extends RoomMessage["t"]>(type: T, handler: (msg: MessageOf<RoomMessage, T>) => void) {
    const set = this.handlers.get(type) ?? new Set();
    const h = handler as Handler;
    set.add(h);
    this.handlers.set(type, set);

    const queued = this.backlog.filter((m) => m.t === type);
    if (queued.length) {
      this.backlog = this.backlog.filter((m) => m.t !== type);
      // Deliver to whoever is subscribed once the current render/effect pass settles.
      queueMicrotask(() => queued.forEach((m) => this.handlers.get(type)?.forEach((fn) => fn(m))));
    }
    return () => void set.delete(h);
  }

  private dispatch(msg: RoomMessage) {
    const set = this.handlers.get(msg.t);
    if (set?.size) set.forEach((h) => h(msg));
    else if (msg.t !== "peer-left") {
      this.backlog.push(msg);
      if (this.backlog.length > BACKLOG_LIMIT) this.backlog.shift();
    }
  }

  // ---- MediaLink ----
  call(stream: MediaStream, kind: CallKind, opts?: CallOptions) {
    if (!this.peer || !this.conn || this.state.status !== "connected") return null;
    const tuning = opts?.sdp;
    const mc = this.peer.call(this.conn.peer, stream, {
      // The receiver mirrors this tuning into its answer, which is what drives our encoder.
      metadata: { kind, tuning },
      sdpTransform: sdpTransformFor(tuning),
    });
    return wrapMediaConnection(mc);
  }

  onIncomingCall(kind: CallKind, handler: CallHandler) {
    const set = this.callHandlers.get(kind) ?? new Set();
    set.add(handler);
    this.callHandlers.set(kind, set);

    const queued = this.callBacklog.filter((c) => c.kind === kind);
    if (queued.length) {
      this.callBacklog = this.callBacklog.filter((c) => c.kind !== kind);
      queueMicrotask(() => queued.forEach(({ session }) => this.deliverCall(kind, session)));
    }
    return () => void set.delete(handler);
  }

  private deliverCall(kind: CallKind, session: MediaSession) {
    const set = this.callHandlers.get(kind);
    // Exactly one owner per session: the most recent subscriber.
    const owner = set && [...set].at(-1);
    if (owner) owner(session);
    else this.callBacklog.push({ kind, session });
  }
}
