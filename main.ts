// v2: separate market-wide capitulation recovery (8h) from non-exhausted 1h impulse (4h).
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

interface PosInfo { price: number; bar: number; hold: number; }
const series = new Map<string, number[]>();
const posInfo = new Map<string, PosInfo>();

await runBars({
  onBatch(state, batch) {
    for (const b of batch.bars) {
      let arr = series.get(b.symbol);
      if (!arr) { arr = []; series.set(b.symbol, arr); }
      arr.push(Number(b.c));
    }
    if (state.warmingUp) return [];
    const orders: OrderInput[] = [];
    let open = state.positions.size;
    for (const [sym, pos] of state.positions) {
      const info = posInfo.get(sym);
      if (info && state.seq - info.bar >= info.hold) {
        orders.push({ side: 'sell', symbol: sym, qty: pos.qty, max_slippage_bps: 200 });
        posInfo.delete(sym);
        open -= 1;
      }
    }
    let mktSum = 0, mktN = 0;
    for (const sym of state.symbols.keys()) {
      const arr = series.get(sym);
      if (arr && arr.length >= 2) { mktSum += arr[arr.length - 1]! / arr[arr.length - 2]! - 1; mktN += 1; }
    }
    const mktR1 = mktN > 0 ? mktSum / mktN : 0;
    const picks: Array<{ sym: string; pri: number; px: number; hold: number }> = [];
    if (state.seq >= 20 && mktR1 <= -0.015) {
      for (const sym of state.symbols.keys()) {
        if (state.positions.has(sym)) continue;
        const arr = series.get(sym);
        if (!arr || arr.length < 2) continue;
        const r1 = arr[arr.length - 1]! / arr[arr.length - 2]! - 1;
        picks.push({ sym, pri: 1 - r1, px: arr[arr.length - 1]!, hold: 8 });
      }
    }
    for (const sym of state.symbols.keys()) {
      if (state.positions.has(sym) || picks.some(p => p.sym === sym)) continue;
      const arr = series.get(sym);
      if (!arr || arr.length < 7) continue;
      const px = arr[arr.length - 1]!;
      const r1 = px / arr[arr.length - 2]! - 1;
      const r6 = px / arr[arr.length - 7]! - 1;
      if (r1 >= 0.014 && r6 <= 0.022) picks.push({ sym, pri: r1, px, hold: 4 });
    }
    picks.sort((a, b) => b.pri - a.pri || (a.sym < b.sym ? -1 : 1));
    let free = Number(state.cash);
    for (const p of picks) {
      if (open >= 4) break;
      const size = Math.floor(Math.min(free * 0.96, Number(state.equity) * 0.24));
      if (size < 100_000_000) continue;
      orders.push({ side: 'buy', symbol: p.sym, notional_quote_units: size, max_slippage_bps: 200 });
      posInfo.set(p.sym, { price: p.px, bar: state.seq, hold: p.hold });
      free -= size;
      open += 1;
    }
    return orders;
  },
});
