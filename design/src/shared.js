// Shared bits for the static mockups: logo, nav, deterministic price series and charts.

const LOGO = (size = 26) => `
<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <circle cx="16" cy="16" r="14" fill="none" stroke="#161821" stroke-width="2.4"/>
  <path d="M2 16 A14 14 0 0 0 30 16 Z" fill="#2E4BF5"/>
  <circle cx="16" cy="11" r="3.2" fill="#161821"/>
</svg>`;

function nav(active, connected = true) {
  const links = ["Markets", "Portfolio", "Resolve", "Create"]
    .map((l) => `<span class="${l === active ? "active" : ""}">${l}</span>`)
    .join("");
  return `
  <header class="nav">
    <div class="brand">${LOGO()}Foresight</div>
    <nav class="nav-links">${links}</nav>
    <div class="search">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      Search markets
    </div>
    <div class="nav-right">${connected
      ? `<span class="balance"><b>1,240.50</b> USDC</span>
      <div class="wallet"><span class="avatar"></span>7xKp…3fQa</div>`
      : `<button class="btn btn-primary" style="height:40px">Connect wallet</button>`}
    </div>
  </header>`;
}

// Seeded random walk so every render is identical.
function series(seed, n, start, end, vol = 0.035) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = [start];
  for (let i = 1; i < n; i++) {
    const drift = (end - pts[i - 1]) / (n - i);
    pts.push(Math.min(0.97, Math.max(0.03, pts[i - 1] + drift + (rnd() - 0.5) * vol)));
  }
  pts[n - 1] = end;
  return pts;
}

function linePath(pts, w, h, pad = 4) {
  const lo = 0, hi = 1;
  return pts
    .map((p, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = pad + (1 - (p - lo) / (hi - lo)) * (h - pad * 2);
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function sparkline(el, seed, start, end, color = "#2E4BF5") {
  const w = el.clientWidth, h = el.clientHeight;
  const pts = series(seed, 60, start, end, 0.05);
  // zoom the y range around the data so small sparklines stay readable
  const min = Math.min(...pts) - 0.03, max = Math.max(...pts) + 0.03;
  const norm = pts.map((p) => (p - min) / (max - min));
  const d = linePath(norm, w, h, 2);
  el.innerHTML = `<svg width="${w}" height="${h}"><path d="${d} L${w},${h} L0,${h} Z" fill="${color}" opacity=".08"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
