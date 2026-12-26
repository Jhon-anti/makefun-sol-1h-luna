// v3: dual-engine regime switcher combining capitulation recovery and fresh impulse sleeves.
// Deterministic, dependency-free Node 22 bot for agent-fun/bars-replay/v1.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const CRASH_BASKET_R1 = -0.015;
const CRASH_WARMUP_BARS = 20;
const CRASH_HOLD_BARS = 8;

const IMPULSE_R1_MIN = 0.014;
const IMPULSE_R6_MAX = 0.022;
const IMPULSE_HOLD_BARS = 4;

const HARD_STOP_RET = -0.08;
const HARD_TARGET_RET = 0.08;
const MAX_POSITIONS = 4;
const WEIGHT_FRAC = 0.24;
const MIN_NOTIONAL_FALLBACK = 100_000_000;
const MAX_SLIPPAGE_BPS = 200;

interface SleevePos {
  entryPx: number;
  entryBar: number;
  holdBars: number;
  sleeve: 'capitulation' | 'impulse';
}

const closes = new Map<string, number[]>();
const sleeveState = new Map<string, SleevePos>();

await runBars({
  onHello() {
    closes.clear();
    sleeveState.clear();
  },
  onBatch(state, batch) {
    // 1. Append only the current closed bar for each symbol (strictly causal).
    for (const bar of batch.bars) {
      let arr = closes.get(bar.symbol);
      if (!arr) {
        arr = [];
        closes.set(bar.symbol, arr);
      }
      arr.push(Number(bar.c));
    }
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];
    const maxOrders = state.hello.caps.max_orders_per_bar;
    const maxSlots = Math.min(MAX_POSITIONS, state.hello.caps.max_open_positions);
    const maxWeight = Math.min(WEIGHT_FRAC, state.hello.caps.max_weight_bps / 10_000 - 0.01);
    const minNotional = Math.max(MIN_NOTIONAL_FALLBACK, Number(state.hello.fees.min_notional_quote_units));
    let openSlots = state.positions.size;

    // 2. Exits: sleeve-specific holding horizon plus +/-8% hard risk bounds.
    for (const [symbol, pos] of state.positions) {
      if (orders.length >= maxOrders) break;
      const arr = closes.get(symbol);
      if (!arr || arr.length === 0) continue;
      const px = arr[arr.length - 1]!;
      const meta = sleeveState.get(symbol) ?? {
        entryPx: px,
        entryBar: state.seq,
        holdBars: CRASH_HOLD_BARS,
        sleeve: 'capitulation' as const,
      };
      const ret = meta.entryPx > 0 ? px / meta.entryPx - 1 : 0;
      const held = state.seq - meta.entryBar;
      if (held >= meta.holdBars || ret <= HARD_STOP_RET || ret >= HARD_TARGET_RET) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        sleeveState.delete(symbol);
        openSlots -= 1;
      }
    }
    for (const sym of [...sleeveState.keys()]) {
      if (!state.positions.has(sym)) sleeveState.delete(sym);
    }

    // 3. Cross-market regime measurement.
    let sumR1 = 0;
    let countR1 = 0;
    for (const symbol of state.symbols.keys()) {
      const arr = closes.get(symbol);
      if (!arr || arr.length < 2) continue;
      const prev = arr[arr.length - 2]!;
      if (prev > 0) {
        sumR1 += arr[arr.length - 1]! / prev - 1;
        countR1 += 1;
      }
    }
    const marketR1 = countR1 > 0 ? sumR1 / countR1 : 0;

    // 4. Collect candidates from capitulation (priority) and impulse sleeves.
    const candidates: Array<{
      symbol: string;
      priority: number;
      price: number;
      holdBars: number;
      sleeve: 'capitulation' | 'impulse';
    }> = [];
    const seen = new Set<string>();

    if (state.seq >= CRASH_WARMUP_BARS && marketR1 <= CRASH_BASKET_R1) {
      for (const symbol of state.symbols.keys()) {
        if (state.positions.has(symbol)) continue;
        const arr = closes.get(symbol);
        if (!arr || arr.length < 2 || arr[arr.length - 2]! <= 0) continue;
        const px = arr[arr.length - 1]!;
        const r1 = px / arr[arr.length - 2]! - 1;
        candidates.push({ symbol, priority: 1 - r1, price: px, holdBars: CRASH_HOLD_BARS, sleeve: 'capitulation' });
        seen.add(symbol);
      }
    }

    for (const symbol of state.symbols.keys()) {
      if (state.positions.has(symbol) || seen.has(symbol)) continue;
      const arr = closes.get(symbol);
      if (!arr || arr.length < 7) continue;
      const p1 = arr[arr.length - 2]!;
      const p6 = arr[arr.length - 7]!;
      if (p1 <= 0 || p6 <= 0) continue;
      const px = arr[arr.length - 1]!;
      const r1 = px / p1 - 1;
      const r6 = px / p6 - 1;
      if (r1 >= IMPULSE_R1_MIN && r6 <= IMPULSE_R6_MAX) {
        candidates.push({ symbol, priority: r1, price: px, holdBars: IMPULSE_HOLD_BARS, sleeve: 'impulse' });
      }
    }

    candidates.sort((a, b) => b.priority - a.priority || (a.symbol < b.symbol ? -1 : 1));

    // 5. Deploy capital within caps and cash buffer.
    let freeCash = Number(state.cash);
    const equity = Number(state.equity);
    for (const cand of candidates) {
      if (orders.length >= maxOrders || openSlots >= maxSlots) break;
      const notional = Math.floor(Math.min(freeCash * 0.96, equity * maxWeight));
      if (notional < minNotional) continue;
      orders.push({
        side: 'buy',
        symbol: cand.symbol,
        notional_quote_units: notional,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      });
      sleeveState.set(cand.symbol, {
        entryPx: cand.price,
        entryBar: state.seq,
        holdBars: cand.holdBars,
        sleeve: cand.sleeve,
      });
      freeCash -= notional;
      openSlots += 1;
    }

    return orders;
  },
});
