export type WebSocketConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface WaveLabWebSocketOptions<TMessage> {
  path: string;
  onMessage: (message: TMessage) => void;
  onStateChange?: (state: WebSocketConnectionState, detail?: string) => void;
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
}

export class WaveLabWebSocket<TMessage = unknown> {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionalClose = false;
  private readonly options: WaveLabWebSocketOptions<TMessage>;

  constructor(options: WaveLabWebSocketOptions<TMessage>) {
    this.options = options;
  }

  private resolveUrl(): string {
    const normalizedPath = this.options.path.startsWith('/')
      ? this.options.path
      : `/${this.options.path}`;

    const wsBase = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.trim();
    if (wsBase) {
      return `${wsBase.replace(/\/+$/, '')}${normalizedPath}`;
    }

    const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
    if (apiBase) {
      const wsOrigin = apiBase
        .replace(/^https:\/\//i, 'wss://')
        .replace(/^http:\/\//i, 'ws://')
        .replace(/\/+$/, '');
      return `${wsOrigin}${normalizedPath}`;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${normalizedPath}`;
  }

  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.intentionalClose = false;
    this.options.onStateChange?.('connecting');

    const socket = new WebSocket(this.resolveUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.options.onStateChange?.('connected');
    };

    socket.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as TMessage;
        this.options.onMessage(parsed);
      } catch {
        this.options.onStateChange?.('error', 'Received non-JSON WebSocket frame');
      }
    };

    socket.onerror = () => {
      this.options.onStateChange?.('error', 'WebSocket transport error');
    };

    socket.onclose = () => {
      this.socket = null;
      if (this.intentionalClose) {
        this.options.onStateChange?.('disconnected');
        return;
      }

      const maxAttempts = this.options.maxReconnectAttempts ?? 5;
      if (this.options.autoReconnect && this.reconnectAttempts < maxAttempts) {
        const delayMs = Math.min(1000 * 2 ** this.reconnectAttempts, 10000);
        this.reconnectAttempts += 1;
        this.options.onStateChange?.('disconnected', `Reconnecting in ${delayMs} ms`);
        this.reconnectTimer = window.setTimeout(() => this.connect(), delayMs);
      } else {
        this.options.onStateChange?.('disconnected');
      }
    };
  }

  send(payload: unknown): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(payload));
    return true;
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.close(1000, 'Client closed');
      this.socket = null;
    }
    this.options.onStateChange?.('disconnected');
  }
}
