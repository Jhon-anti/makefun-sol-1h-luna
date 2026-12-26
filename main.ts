// v1 baseline: enter either 1h breakout >= 1.5% or 1h drop <= -1.5%, hold 5 bars.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const series = new Map<string, number[]>();
const opened = new Map<string, number>();

await runBars({
  onBatch(state, batch) {
    for (const b of batch.bars) {
      let arr = series.get(b.symbol);
      if (!arr) { arr = []; series.set(b.symbol, arr); }
      arr.push(Number(b.c));
    }
    if (state.warmingUp) return [];
    const orders: OrderInput[] = [];
    for (const [sym, pos] of state.positions) {
      if (state.seq - (opened.get(sym) ?? state.seq) >= 5) {
        orders.push({ side: 'sell', symbol: sym, qty: pos.qty, max_slippage_bps: 200 });
        opened.delete(sym);
      }
    }
    let free = Number(state.cash);
    let open = state.positions.size;
    for (const sym of state.symbols.keys()) {
      if (open >= 4 || state.positions.has(sym)) continue;
      const arr = series.get(sym);
      if (!arr || arr.length < 2) continue;
      const r1 = arr[arr.length - 1]! / arr[arr.length - 2]! - 1;
      if (r1 >= 0.015 || r1 <= -0.015) {
        const size = Math.floor(Math.min(free * 0.96, Number(state.equity) * 0.24));
        if (size < 100_000_000) continue;
        orders.push({ side: 'buy', symbol: sym, notional_quote_units: size, max_slippage_bps: 200 });
        opened.set(sym, state.seq);
        free -= size;
        open += 1;
      }
    }
    return orders;
  },
});
