
'use strict';

const $ = (id) => document.getElementById(id);

const state = {
  sockets: [],
  reconnectTimer: null,
  reconnectDelay: 2000,
  candles: [],
  lastPrice: 0,
  markPrice: 0,
  previousClose: 0,
  trades: [],
  footprint: new Map(),
  bids: [],
  asks: [],
  positions: [],
  history: [],
  chart: null,
  connected: 0
};

const STORAGE_KEY = 'plutos-flow-paper-v1';
const SYMBOL = 'btcusdt';
const PRICE_STEP = 10;
const MAX_TRADES = 500;
const MAX_CANDLES = 120;

function number(value, decimals = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '--';

  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function setText(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

function setConnection(connected, message) {
  state.connected = connected ? 1 : 0;
  setText('connection-status', message);

  const dot = $('connection-dot');

  if (dot) {
    dot.style.background = connected ? '#00d69a' : '#ff5268';
  }
}

function savePaperData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      positions: state.positions,
      history: state.history
    }));
  } catch (error) {
    console.warn('No se pudo guardar la simulación:', error);
  }
}

function loadPaperData() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || '{}'
    );

    state.positions = Array.isArray(saved.positions)
      ? saved.positions
      : [];

    state.history = Array.isArray(saved.history)
      ? saved.history
      : [];
  } catch {
    state.positions = [];
    state.history = [];
  }

  renderPositions();
}

function createChart() {
  const container = $('chart');
  if (!container) return;

  container.innerHTML = '';

  const canvas = document.createElement('canvas');

  canvas.style.width = '100%';
  canvas.style.height = '280px';
  canvas.style.display = 'block';

  container.appendChild(canvas);
  state.chart = canvas;

  if ('ResizeObserver' in window) {
    new ResizeObserver(drawChart).observe(container);
  }

  drawChart();
}

function drawChart() {
  const canvas = state.chart;
  if (!canvas) return;

  const rect = canvas.getBoundingClientRect();

  if (!rect.width || !rect.height) return;

  const ratio = window.devicePixelRatio || 1;

  canvas.width = Math.floor(rect.width * ratio);
  canvas.height = Math.floor(rect.height * ratio);

  const ctx = canvas.getContext('2d');

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  const width = rect.width;
  const height = rect.height;

  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = '#0b1321';
  ctx.fillRect(0, 0, width, height);

  const candles = state.candles.slice(-60);

  if (!candles.length) {
    ctx.fillStyle = '#8291a8';
    ctx.font = '13px Arial';

    ctx.fillText(
      'Esperando velas reales de Binance...',
      15,
      30
    );

    return;
  }

  const high = Math.max(...candles.map(c => c.high));
  const low = Math.min(...candles.map(c => c.low));

  const range = high - low || 1;

  const top = 15;
  const bottom = height - 20;
  const chartHeight = bottom - top;

  const candleWidth = Math.max(
    3,
    Math.min(12, width / candles.length * 0.55)
  );

  const slot = width / candles.length;

  const y = (price) =>
    bottom - ((price - low) / range) * chartHeight;

  ctx.strokeStyle = '#24334b';
  ctx.lineWidth = 1;

  for (let i = 0; i < 5; i++) {
    const gy = top + (chartHeight / 4) * i;

    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  candles.forEach((candle, index) => {
    const x = slot * index + slot / 2;

    const rising = candle.close >= candle.open;

    const color = rising ? '#00d69a' : '#ff5268';

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(x, y(candle.high));
    ctx.lineTo(x, y(candle.low));
    ctx.stroke();

    const bodyTop = y(
      Math.max(candle.open, candle.close)
    );

    const bodyBottom = y(
      Math.min(candle.open, candle.close)
    );

    const bodyHeight = Math.max(
      1,
      bodyBottom - bodyTop
    );

    ctx.fillRect(
      x - candleWidth / 2,
      bodyTop,
      candleWidth,
      bodyHeight
    );
  });

  ctx.fillStyle = '#8291a8';
  ctx.font = '10px Arial';

  ctx.fillText(number(high, 1), 6, 12);
  ctx.fillText(number(low, 1), 6, height - 5);
}

async function loadHistoricalCandles() {
  try {
    const url =
      'https://fapi.binance.com/fapi/v1/klines' +
      '?symbol=BTCUSDT&interval=1m&limit=100';

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    state.candles = data.map(k => ({
      time: Number(k[0]),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5])
    }));

    const last = state.candles[state.candles.length - 1];

    if (last) {
      state.lastPrice = last.close;
      updatePriceDisplay();
    }

    drawChart();

  } catch (error) {
    console.warn(
      'No se pudieron cargar las velas históricas:',
      error
    );
  }
}

function updateKline(k) {
  const candle = {
    time: Number(k.t),
    open: Number(k.o),
    high: Number(k.h),
    low: Number(k.l),
    close: Number(k.c),
    volume: Number(k.v)
  };

  const last = state.candles[state.candles.length - 1];

  if (last && last.time === candle.time) {
    state.candles[state.candles.length - 1] = candle;
  } else {
    state.candles.push(candle);
  }

  if (state.candles.length > MAX_CANDLES) {
    state.candles.shift();
  }

  state.lastPrice = candle.close;
  state.previousClose = candle.open;

  updatePriceDisplay();
  drawChart();
  checkPositions();
}

function updatePriceDisplay() {
  if (!state.lastPrice) return;

  setText(
    'last-price',
    '$' + number(state.lastPrice, 2)
  );

  const change = state.previousClose
    ? (
        (state.lastPrice - state.previousClose) /
        state.previousClose
      ) * 100
    : 0;

  const changeElement = $('price-change');

  if (changeElement) {
    changeElement.textContent =
      `${change >= 0 ? '+' : ''}${number(change, 3)}%`;

    changeElement.style.color =
      change >= 0 ? '#00d69a' : '#ff5268';
  }
}

function handleTrade(trade) {
  const price = Number(trade.p);
  const quantity = Number(trade.q);
  const buyerIsMaker = Boolean(trade.m);

  if (
    !Number.isFinite(price) ||
    !Number.isFinite(quantity)
  ) return;

  const side = buyerIsMaker ? 'SELL' : 'BUY';

  state.trades.push({
    price,
    quantity,
    side,
    time: Number(trade.T || Date.now())
  });

  if (state.trades.length > MAX_TRADES) {
    state.trades.shift();
  }

  const bucket =
    Math.round(price / PRICE_STEP) * PRICE_STEP;

  const row = state.footprint.get(bucket) || {
    buy: 0,
    sell: 0
  };

  row[side === 'BUY' ? 'buy' : 'sell'] += quantity;

  state.footprint.set(bucket, row);

  state.lastPrice = price;

  updatePriceDisplay();
  renderOrderFlow();
  renderFootprint();
  checkPositions();
}

function renderOrderFlow() {
  const now = Date.now();

  const recent = state.trades.filter(
    t => now - t.time <= 30000
  );

  let buy = 0;
  let sell = 0;

  recent.forEach(t => {
    if (t.side === 'BUY') {
      buy += t.quantity;
    } else {
      sell += t.quantity;
    }
  });

  const total = buy + sell;
  const delta = buy - sell;

  const html = `
    <p>Compras agresoras:
      <strong style="color:#00d69a">
        ${number(buy, 4)} BTC
      </strong>
    </p>

    <p>Ventas agresoras:
      <strong style="color:#ff5268">
        ${number(sell, 4)} BTC
      </strong>
    </p>

    <p>Delta:
      <strong>
        ${delta >= 0 ? '+' : ''}${number(delta, 4)} BTC
      </strong>
    </p>

    <p>Operaciones: ${recent.length}</p>

    <p>Periodo: últimos 30 segundos</p>

    <p>Participación compradora:
      ${total ? number(buy / total * 100, 1) : '0.0'}%
    </p>
  `;

  const el = $('order-flow');

  if (el) {
    el.innerHTML = html;
  }
}

function renderFootprint() {
  const el = $('footprint');
  if (!el) return;

  const rows = [...state.footprint.entries()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 12);

  if (!rows.length) {
    el.textContent =
      'Esperando operaciones reales...';

    return;
  }

  const table = document.createElement('div');

  const heading = document.createElement('p');

  heading.textContent =
    'Precio | Compras BTC | Ventas BTC | Delta';

  heading.style.color = '#8291a8';

  table.appendChild(heading);

  rows.forEach(([price, values]) => {
    const line = document.createElement('p');

    const delta = values.buy - values.sell;

    line.textContent =
      `${number(price, 0)} | ` +
      `${number(values.buy, 4)} | ` +
      `${number(values.sell, 4)} | ` +
      `${delta >= 0 ? '+' : ''}${number(delta, 4)}`;

    line.style.color =
      delta >= 0 ? '#00d69a' : '#ff5268';

    table.appendChild(line);
  });

  el.replaceChildren(table);
}

function renderBookSide(id, entries, color) {
  const el = $(id);
  if (!el) return;

  el.replaceChildren();

  entries.slice(0, 10).forEach(([price, quantity]) => {
    const line = document.createElement('div');

    line.textContent =
      `${number(price, 1)}  ·  ${number(quantity, 4)}`;

    line.style.color = color;
    line.style.padding = '3px 0';

    el.appendChild(line);
  });

  if (!entries.length) {
    el.textContent = 'Esperando datos...';
  }
}

function updateOrderBook(data) {
  state.bids = (data.b || [])
    .map(row => [
      Number(row[0]),
      Number(row[1])
    ])
    .filter(row => row[1] > 0)
    .sort((a, b) => b[0] - a[0]);

  state.asks = (data.a || [])
    .map(row => [
      Number(row[0]),
      Number(row[1])
    ])
    .filter(row => row[1] > 0)
    .sort((a, b) => a[0] - b[0]);

  renderBookSide(
    'bids',
    state.bids,
    '#00d69a'
  );

  renderBookSide(
    'asks',
    state.asks,
    '#ff5268'
  );
}

function connectMarketStreams() {
  const streams = [
    `${SYMBOL}@kline_1m`,
    `${SYMBOL}@aggTrade`,
    `${SYMBOL}@markPrice@1s`
  ].join('/');

  const url =
    `wss://fstream.binance.com/market/stream?streams=${streams}`;

  connectSocket(url, handleMarketMessage);
}

function connectDepthStream() {
  const url =
    `wss://fstream.binance.com/public/stream?streams=${SYMBOL}@depth20@100ms`;

  connectSocket(url, handleDepthMessage);
}

function connectSocket(url, handler) {
  let socket;

  try {
    socket = new WebSocket(url);
    state.sockets.push(socket);

  } catch (error) {
    console.error(
      'No se pudo crear WebSocket:',
      error
    );

    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    state.reconnectDelay = 2000;

    setConnection(
      true,
      'Conectado a Binance'
    );
  };

  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);

      handler(message.data || message);

    } catch (error) {
      console.warn(
        'Mensaje WebSocket no válido:',
        error
      );
    }
  };

  socket.onerror = () => {
    setConnection(
      false,
      'Error de conexión'
    );
  };

  socket.onclose = () => {
    state.sockets = state.sockets.filter(
      item => item !== socket
    );

    setConnection(
      false,
      'Reconectando...'
    );

    scheduleReconnect();
  };
}

function handleMarketMessage(data) {
  if (data.e === 'kline' && data.k) {
    updateKline(data.k);

  } else if (data.e === 'aggTrade') {
    handleTrade(data);

  } else if (data.e === 'markPriceUpdate') {
    state.markPrice = Number(data.p);
    checkPositions();
  }
}

function handleDepthMessage(data) {
  if (
    data.e === 'depthUpdate' ||
    data.lastUpdateId !== undefined
  ) {
    updateOrderBook(data);
  }
}

function scheduleReconnect() {
  if (state.reconnectTimer) return;

  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;

    state.sockets.forEach(socket => {
      try {
        socket.close();
      } catch {}
    });

    state.sockets = [];

    connectMarketStreams();
    connectDepthStream();

  }, state.reconnectDelay);

  state.reconnectDelay = Math.min(
    state.reconnectDelay * 2,
    30000
  );
}

function openPaperPosition(side) {
  const price = state.markPrice || state.lastPrice;

  const capital = Number($('capital')?.value);
  const slPercent = Number($('stop-loss')?.value);
  const tpPercent = Number($('take-profit')?.value);

  if (!price || !Number.isFinite(price)) {
    setText(
      'trade-message',
      'Esperando un precio real de Binance.'
    );

    return;
  }

  if (
    !Number.isFinite(capital) ||
    capital <= 0 ||
    !Number.isFinite(slPercent) ||
    slPercent <= 0 ||
    !Number.isFinite(tpPercent) ||
    tpPercent <= 0
  ) {
    setText(
      'trade-message',
      'Revisa capital, Stop Loss y Take Profit.'
    );

    return;
  }

  const quantity = capital / price;

  const position = {
    id: Date.now(),
    side,
    entry: price,
    quantity,
    capital,

    stop: side === 'LONG'
      ? price * (1 - slPercent / 100)
      : price * (1 + slPercent / 100),

    target: side === 'LONG'
      ? price * (1 + tpPercent / 100)
      : price * (1 - tpPercent / 100),

    openedAt: new Date().toISOString()
  };

  state.positions.push(position);

  savePaperData();
  renderPositions();

  setText(
    'trade-message',
    `${side} simulado abierto a ${number(price, 2)} USDT.`
  );
}

function calculatePnl(position, price) {
  const direction =
    position.side === 'LONG' ? 1 : -1;

  return (
    (price - position.entry) *
    position.quantity *
    direction
  );
}

function checkPositions() {
  const price = state.markPrice || state.lastPrice;

  if (!price) return;

  const remaining = [];

  state.positions.forEach(position => {
    let reason = '';

    if (position.side === 'LONG') {
      if (price <= position.stop) {
        reason = 'Stop Loss';
      } else if (price >= position.target) {
        reason = 'Take Profit';
      }

    } else {
      if (price >= position.stop) {
        reason = 'Stop Loss';
      } else if (price <= position.target) {
        reason = 'Take Profit';
      }
    }

    if (reason) {
      state.history.unshift({
        ...position,
        exit: price,
        pnl: calculatePnl(position, price),
        reason,
        closedAt: new Date().toISOString()
      });

    } else {
      remaining.push(position);
    }
  });

  if (remaining.length !== state.positions.length) {
    state.positions = remaining;

    savePaperData();
    renderPositions();

  } else {
    renderPositions();
  }
}

function renderPositions() {
  const el = $('positions');
  if (!el) return;

  el.replaceChildren();

  if (!state.positions.length) {
    const empty = document.createElement('p');

    empty.textContent =
      'No hay posiciones abiertas.';

    el.appendChild(empty);
  }

  const price = state.markPrice || state.lastPrice;

  state.positions.forEach(position => {
    const pnl = price
      ? calculatePnl(position, price)
      : 0;

    const card = document.createElement('div');

    card.style.padding = '10px';
    card.style.marginBottom = '8px';
    card.style.border = '1px solid #24334b';
    card.style.borderRadius = '8px';

    const title = document.createElement('strong');

    title.textContent =
      `${position.side} · ${number(position.entry, 2)} USDT`;

    title.style.color =
      position.side === 'LONG'
        ? '#00d69a'
        : '#ff5268';

    const details = document.createElement('p');

    details.textContent =
      `Cantidad: ${number(position.quantity, 6)} BTC | ` +
      `SL: ${number(position.stop, 2)} | ` +
      `TP: ${number(position.target, 2)}`;

    const result = document.createElement('p');

    result.textContent =
      `PnL no realizado: ` +
      `${pnl >= 0 ? '+' : ''}${number(pnl, 4)} USDT`;

    result.style.color =
      pnl >= 0 ? '#00d69a' : '#ff5268';

    const close = document.createElement('button');

    close.textContent = 'CERRAR SIMULACIÓN';
    close.style.background = '#397cff';
    close.style.marginTop = '5px';

    close.addEventListener('click', () => {
      closePaperPosition(position.id);
    });

    card.append(
      title,
      details,
      result,
      close
    );

    el.appendChild(card);
  });

  if (state.history.length) {
    const heading = document.createElement('h4');

    heading.textContent =
      'Historial de operaciones';

    el.appendChild(heading);

    state.history.slice(0, 10).forEach(item => {
      const line = document.createElement('p');

      line.textContent =
        `${item.side} · ${item.reason} · ` +
        `${item.pnl >= 0 ? '+' : ''}${number(item.pnl, 4)} USDT`;

      line.style.color =
        item.pnl >= 0 ? '#00d69a' : '#ff5268';

      el.appendChild(line);
    });
  }
}

function closePaperPosition(id) {
  const price = state.markPrice || state.lastPrice;

  if (!price) return;

  const position = state.positions.find(
    item => item.id === id
  );

  if (!position) return;

  state.history.unshift({
    ...position,
    exit: price,
    pnl: calculatePnl(position, price),
    reason: 'Cierre manual',
    closedAt: new Date().toISOString()
  });

  state.positions = state.positions.filter(
    item => item.id !== id
  );

  savePaperData();
  renderPositions();
}

function start() {
  loadPaperData();
  createChart();

  $('long-button')?.addEventListener('click', () => {
    openPaperPosition('LONG');
  });

  $('short-button')?.addEventListener('click', () => {
    openPaperPosition('SHORT');
  });

  loadHistoricalCandles();

  connectMarketStreams();
  connectDepthStream();

  window.addEventListener('online', () => {
    if (
      !state.sockets.some(
        socket => socket.readyState === WebSocket.OPEN
      )
    ) {
      connectMarketStreams();
      connectDepthStream();
    }
  });

  window.addEventListener('resize', drawChart);

  setInterval(() => {
    renderOrderFlow();
    renderPositions();
  }, 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
