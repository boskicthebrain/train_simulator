import type { Route } from './route';
import type { Runner } from './traffic';
import { BOUNDS, LINES, STATIONS } from './track';
import type { Train } from './trains';

export const COLORS: Record<Train['operator'], string> = { SBB: '#ff3b3b', ÖBB: '#ffffff', ČD: '#5cc2ff', DB: '#ff9a3c' };

const [X0, X1, Z0, Z1] = [BOUNDS.x0 + 400, BOUNDS.x1 - 200, BOUNDS.z0 + 700, BOUNDS.z1 - 600];

/** Railway map. A click on a station chooses where to drive. */
export function buildMap(root: HTMLElement, choose: (station: number) => void) {
  const canvas = document.createElement('canvas');
  root.append(canvas);
  root.style.aspectRatio = `${(X1 - X0) / (Z1 - Z0)}`;
  const percent = (x: number, z: number) => [((x - X0) / (X1 - X0)) * 100, ((z - Z0) / (Z1 - Z0)) * 100];
  const buttons = STATIONS.map((st, i) => {
    const button = document.createElement('button');
    const { pos } = st.line.frame(st.s);
    const [x, y] = percent(pos.x, pos.z);
    button.className = `halt ${st.village ? 'village' : 'city'}${st.sbahn ? ' sbahn' : ''}`;
    button.style.left = `${x}%`;
    button.style.top = `${y}%`;
    button.style.setProperty('--color', COLORS[st.country]);
    button.innerHTML = `<i></i><span>${st.name}</span>`;
    button.addEventListener('click', () => choose(i));
    root.append(button);
    return button;
  });

  // The stops of the S-Bahn are too close together for names on the map.
  const list = document.createElement('div');
  list.className = 'stops';
  list.innerHTML = '<b>S-Bahn Wien</b>';
  root.append(list);
  const rows = STATIONS.flatMap((st, i) => {
    if (!st.sbahn) return [];
    const row = document.createElement('button');
    row.textContent = st.name;
    row.addEventListener('click', () => choose(i));
    list.append(row);
    return [{ row, i }];
  });

  const me = document.createElement('div');
  me.className = 'me';
  root.append(me);

  return (route: Route, head: number, target: number, runners: Runner[], stopsAt: (station: number) => boolean) => {
    const ratio = Math.min(window.devicePixelRatio, 2);
    const [w, h] = [root.clientWidth, root.clientHeight];
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const c = canvas.getContext('2d')!;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    c.lineJoin = c.lineCap = 'round';
    const to = (p: { x: number; z: number }) => [((p.x - X0) / (X1 - X0)) * w, ((p.z - Z0) / (Z1 - Z0)) * h] as const;
    const draw = (points: { x: number; z: number }[], color: string, width: number) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      points.forEach((p, i) => (i ? c.lineTo(...to(p)) : c.moveTo(...to(p))));
      c.stroke();
    };
    for (const line of LINES) draw([...line.samples.filter((_, i) => i % 30 === 0), line.samples[line.samples.length - 1]], '#6f86b8', 4);
    const goal = route.stops.find((st) => st.station === target && st.u > head)?.u ?? route.length;
    const way: { x: number; z: number }[] = [];
    for (let u = head; u < goal; u += 70) way.push(route.frame(u).pos);
    way.push(route.frame(goal).pos);
    draw(way, '#ffd54a', 6);
    for (const r of runners) {
      const [x, y] = to(r.route.frame(r.head).pos);
      c.fillStyle = COLORS[r.train.operator];
      c.strokeStyle = '#0c1c3c';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, 5, 0, 7);
      c.fill();
      c.stroke();
    }
    const f = route.frame(head);
    const [x, y] = percent(f.pos.x, f.pos.z);
    me.style.left = `${x}%`;
    me.style.top = `${y}%`;
    me.style.rotate = `${Math.atan2(f.tan.z, f.tan.x)}rad`;
    for (const { row, i } of rows) {
      row.classList.toggle('target', i === target);
      row.classList.toggle('closed', !stopsAt(i));
    }
    buttons.forEach((button, i) => {
      button.classList.toggle('target', i === target);
      button.classList.toggle('closed', !stopsAt(i));
    });
  };
}
